import type { ArticleImage } from './data'

export function ArticleCover({ image, featured = false, className }: {
  image: ArticleImage; featured?: boolean; className?: string
}) {
  const layout = className ?? (featured ? 'story-article-cover' : 'work-article-cover')
  const photo = image.attribution
  return <figure className={layout + (image.kind === 'chart' ? ' article-cover-chart' : '')}>
    <img src={image.src} alt={image.alt} fetchPriority={featured ? 'high' : undefined}
      loading={featured ? undefined : 'lazy'} />
    <figcaption>{image.credit}{photo && <>
      {' · '}<a href={photo.source_url}>{photo.author} / Wikimedia Commons</a>
      {' · '}<a href={photo.license_url}>{photo.license_name}</a>
    </>}</figcaption>
  </figure>
}
