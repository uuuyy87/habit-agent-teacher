
        const finalRoutes = [
{"path":"/", component: Vue.defineAsyncComponent(() => loadModule("./HomePage.vue", _options)) },
{"path":"/calendar", component: Vue.defineAsyncComponent(() => loadModule("./CalendarPage.vue", _options)) },
{"path":"/audit", component: Vue.defineAsyncComponent(() => loadModule("./AuditPage.vue", _options)) },
{"path":"/settings", component: Vue.defineAsyncComponent(() => loadModule("./SettingsPage.vue", _options)) },
{"path":"/chat","name":"chat", component: Vue.defineAsyncComponent(() => loadModule("./ChatPage.vue", _options)) }
];
        finalRoutes.push({ path: '/:pathMatch(.*)*', redirect: '/' });

        window.appRoutes = finalRoutes;
        const _router = VueRouter.createRouter({
            history: VueRouter.createWebHashHistory(),
            routes: finalRoutes
        });

        if (typeof window.appRouterSetup === 'function') {
            window.appRouterSetup(_router);
        }
    