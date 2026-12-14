// ============================================================================
// lib/catalog-page-operations.js — Catalog page operations policy
// ============================================================================

var defaultPagination = require('./pagination');
var defaultFormatters = require('./formatters');

function errorMessage(error, fallback) {
    return error && error.message ? error.message : fallback;
}

function create(dependencies) {
    dependencies = dependencies || {};

    var sources = dependencies.sources;
    if (!sources) {
        var api = dependencies.api || require('./api');
        sources = {
            catalog: api.catalog,
            search: api.search,
            schedule: api.schedule
        };
    }

    var effects = dependencies.effects;
    if (!effects) {
        var pageEffects = require('./page-effects');
        effects = {
            catalog: pageEffects.catalog,
            search: pageEffects.search,
            schedule: pageEffects.schedule,
            error: pageEffects.error
        };
    }
    var pagination = dependencies.pagination || defaultPagination;
    var formatters = dependencies.formatters || defaultFormatters;
    var logo = dependencies.logo || '';
    var catalogView = dependencies.catalogView || '';
    var pageSize = dependencies.pageSize || require('./api').PAGE_SIZE;
    var pluginTitle = dependencies.pluginTitle || '';

    function initializeCatalogPage(page, title) {
        page.type = 'raw';
        page.metadata.title = title;
        page.metadata.icon = logo;
        page.metadata.glwview = catalogView;
        page.metadata.error = '';
        page.model.contents = 'grid';
        page.entries = 0;
        page.loading = true;
    }

    function catalog(page, title) {
        initializeCatalogPage(page, title);

        var pager = pagination.create({
            maxPrefetchPage: 1,
            loadPage: function (pageNumber, callback) {
                sources.catalog(pageNumber, function (err, result) {
                    if (err) {
                        callback(err);
                        return;
                    }

                    var data = result && result.data ? result.data : {};
                    callback(null, {
                        items: formatters.catalog(data),
                        hasMore: !!(data.data && data.data.length >= pageSize),
                        cacheHit: !!(result && result.cacheHit)
                    });
                });
            },
            lifecycle: {
                start: function () {
                    if (page.entries === 0) page.loading = true;
                },
                end: function () {
                    page.loading = false;
                },
                items: function (items) {
                    page.metadata.error = '';
                    page.entries += effects.catalog(page, items);
                },
                error: function (error) {
                    // The view shows the error as a full-page overlay; once
                    // entries are loaded, keep them usable instead.
                    if (page.entries > 0) return;
                    page.metadata.error = 'Ошибка загрузки каталога: ' +
                        errorMessage(error, 'повторите попытку');
                },
                more: function (hasMore) {
                    page.haveMore(hasMore);
                }
            }
        });

        page.asyncPaginator = pager.load;
        pager.load();
    }

    function search(page, query) {
        page.metadata.title = pluginTitle + ' — Поиск: ' + query;
        page.type = 'directory';
        page.loading = true;
        page.entries = 0;

        if (!query || query.trim().length < 2) {
            effects.error(page, 'Минимум 2 символа для поиска');
            page.loading = false;
            return;
        }

        sources.search(query, 1, function (err, result) {
            page.loading = false;
            if (err) {
                effects.error(page, 'Ошибка поиска: ' +
                    errorMessage(err, 'повторите попытку'));
                return;
            }

            var data = result && result.data ? result.data : {};
            page.entries += effects.search(page, formatters.catalog(data));
        });
    }

    function schedule(page) {
        page.type = 'directory';
        page.metadata.title = 'Расписание';
        page.loading = true;

        sources.schedule(function (err, result) {
            page.loading = false;
            if (err) {
                effects.error(page, 'Ошибка загрузки расписания');
                return;
            }

            var data = result && result.data ? result.data : {};
            effects.schedule(page, formatters.schedule(data.data || []));
        });
    }

    return {
        catalog: catalog,
        search: search,
        schedule: schedule
    };
}

module.exports = { create: create };
