import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '../views/HomeView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** Show the compact catalog search in the header. */
    headerSearch?: boolean
  }
}

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView
    },
    {
      path: '/catalog',
      name: 'catalog',
      component: () => import('../views/CatalogView.vue'),
      meta: { headerSearch: true }
    },
    {
      path: '/catalog/:owner/:repo/:id',
      name: 'detail',
      component: () => import('../views/DetailView.vue'),
      meta: { headerSearch: true }
    },
    {
      path: '/configure',
      name: 'configure',
      component: () => import('../views/ConfigureView.vue')
    },
    {
      // unknown paths (e.g. old /gallery links) go to the marketplace home instead of a blank page
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ],
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    // filter and sort changes on the catalog replace the query: keep the scroll position
    if (to.path === from.path) return false
    return { top: 0 }
  }
})

export default router
