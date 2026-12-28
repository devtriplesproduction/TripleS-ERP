import type { MetadataRoute } from 'next'

/**
 * Private internal ERP — disallow all search engine crawlers (including Googlebot)
 * from indexing or crawling any route or asset.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        disallow: '/',
      },
    ],
  }
}
