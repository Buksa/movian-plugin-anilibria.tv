var assert = require('assert');
var catalogPage = require('../lib/catalog-page-operations');

function test(name, fn) {
    try {
        fn();
        console.log('ok - ' + name);
    } catch (err) {
        console.error('not ok - ' + name);
        throw err;
    }
}

function page() {
    return {
        metadata: {},
        model: {},
        entries: 0,
        loading: null,
        haveMore: function (value) {
            this.more = value;
        }
    };
}

function renderablePage() {
    var target = page();
    target.items = [];
    target.appendItem = function (url, type, metadata) {
        this.items.push({
            url: url,
            type: type,
            metadata: metadata
        });
    };
    return target;
}

function dependencies(overrides) {
    var pagerOptions;
    var deps = {
        sources: {
            catalog: function (pageNumber, callback) {
                callback(null, { data: { data: [] } });
            },
            search: function (query, pageNumber, callback) {
                callback(null, { data: { data: [] } });
            },
            schedule: function (callback) {
                callback(null, { data: { data: [] } });
            }
        },
        effects: {
            catalog: function () {},
            search: function () {},
            schedule: function () {},
            error: function () {}
        },
        formatters: {
            catalog: function (data) { return data.data || []; },
            schedule: function (data) { return data; }
        },
        pagination: {
            create: function (options) {
                pagerOptions = options;
                return {
                    load: function () {
                        options.lifecycle.start();
                        options.loadPage(1, function (err, result) {
                            if (err) options.lifecycle.error(err);
                            else {
                                options.lifecycle.items(result.items);
                                options.lifecycle.more(result.hasMore);
                            }
                            options.lifecycle.end();
                        });
                    }
                };
            }
        },
        logo: 'logo.png',
        catalogView: 'views/catalog.view',
        pageSize: 2,
        pluginTitle: 'AniLibria'
    };

    Object.keys(overrides || {}).forEach(function (key) {
        deps[key] = overrides[key];
    });
    deps.pagerOptions = function () { return pagerOptions; };
    return deps;
}

test('owns catalog page lifecycle and pagination state', function () {
    var target = page();
    var rendered;
    var deps = dependencies({
        sources: {
            catalog: function (pageNumber, callback) {
                assert.strictEqual(pageNumber, 1);
                callback(null, {
                    data: { data: ['release-1', 'release-2'] },
                    cacheHit: true
                });
            }
        },
        formatters: {
            catalog: function (data) {
                return data.data.map(function (item) {
                    return { url: item, type: 'video', metadata: { title: item } };
                });
            }
        },
        effects: {
            catalog: function (page, items) {
                rendered = items;
                return items.length;
            }
        }
    });
    var route = catalogPage.create(deps);

    route.catalog(target, 'Каталог');

    assert.strictEqual(target.type, 'raw');
    assert.strictEqual(target.metadata.title, 'Каталог');
    assert.strictEqual(target.metadata.icon, 'logo.png');
    assert.strictEqual(target.metadata.glwview, 'views/catalog.view');
    assert.strictEqual(target.model.contents, 'grid');
    assert.strictEqual(target.entries, 2);
    assert.strictEqual(target.loading, false);
    assert.strictEqual(target.more, true);
    assert.strictEqual(rendered.length, 2);
    assert.strictEqual(deps.pagerOptions().maxPrefetchPage, 1);
});

test('publishes catalog transport errors through metadata state', function () {
    var target = page();
    var deps = dependencies({
        sources: {
            catalog: function (pageNumber, callback) {
                callback(new Error('catalog unavailable'));
            }
        }
    });

    catalogPage.create(deps).catalog(target, 'Каталог');

    assert.strictEqual(target.loading, false);
    assert.strictEqual(
        target.metadata.error,
        'Ошибка загрузки каталога: catalog unavailable'
    );
});

test('keeps loaded catalog entries visible after a later page error', function () {
    var target = page();
    var deps = dependencies({});

    catalogPage.create(deps).catalog(target, 'Каталог');
    target.entries = 25;
    deps.pagerOptions().lifecycle.error(new Error('HTTP 500'));

    assert.strictEqual(target.metadata.error, '');
});

test('owns search validation and successful projection', function () {
    var target = page();
    var rendered;
    var sourceCalled = false;
    var deps = dependencies({
        sources: {
            search: function (query, pageNumber, callback) {
                sourceCalled = true;
                assert.strictEqual(query, 'naruto');
                assert.strictEqual(pageNumber, 1);
                callback(null, { data: { data: ['result'] } });
            }
        },
        formatters: {
            catalog: function (data) { return data.data; }
        },
        effects: {
            search: function (page, items) {
                rendered = items;
                return items.length;
            }
        }
    });

    catalogPage.create(deps).search(target, 'naruto');

    assert.strictEqual(target.metadata.title, 'AniLibria — Поиск: naruto');
    assert.strictEqual(target.type, 'directory');
    assert.strictEqual(target.loading, false);
    assert.strictEqual(target.entries, 1);
    assert.deepStrictEqual(rendered, ['result']);
    assert.strictEqual(sourceCalled, true);
});

test('keeps search empty validation and schedule lifecycle policy', function () {
    var emptyPage = page();
    var schedulePage = page();
    var errors = [];
    var scheduled;
    var formattedSchedule;
    var deps = dependencies({
        sources: {
            search: function () {
                throw new Error('search source should not run');
            },
            schedule: function (callback) {
                callback(null, { data: { data: ['day'] } });
            }
        },
        formatters: {
            schedule: function (data) {
                formattedSchedule = data;
                return [{
                    day: 'Расписание',
                    items: ['prepared-day']
                }];
            }
        },
        effects: {
            error: function (page, message) {
                errors.push(message);
            },
            schedule: function (page, days) {
                scheduled = days;
            }
        }
    });
    var route = catalogPage.create(deps);

    route.search(emptyPage, 'a');
    route.schedule(schedulePage);

    assert.strictEqual(emptyPage.loading, false);
    assert.deepStrictEqual(errors, ['Минимум 2 символа для поиска']);
    assert.strictEqual(schedulePage.type, 'directory');
    assert.strictEqual(schedulePage.metadata.title, 'Расписание');
    assert.strictEqual(schedulePage.loading, false);
    assert.deepStrictEqual(formattedSchedule, ['day']);
    assert.deepStrictEqual(scheduled, [{
        day: 'Расписание',
        items: ['prepared-day']
    }]);
});

test('composes default API, formatter, and page effects adapters', function () {
    var target = renderablePage();
    var operations = catalogPage.create({
        api: {
            search: function (query, pageNumber, callback) {
                assert.strictEqual(query, 'naruto');
                assert.strictEqual(pageNumber, 1);
                callback(null, {
                    data: {
                        data: [{ id: 9, name: { main: 'Release' } }]
                    }
                });
            }
        },
        pluginTitle: 'AniLibria'
    });

    operations.search(target, 'naruto');

    assert.strictEqual(target.type, 'directory');
    assert.strictEqual(target.items.length, 1);
    assert.strictEqual(target.items[0].url, 'anilibria:release:9');
    assert.strictEqual(target.items[0].metadata.title, 'Release');
    assert.strictEqual(target.entries, 1);
});
