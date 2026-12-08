/** Search the already loaded public catalog; no extra network request per key. */
export function normalizeCatalogSearch(value:string){
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').trim()
}
export function matchesCatalogSearch(product:{name:string;brand:string;category:string;description:string},query:string){
  const words=normalizeCatalogSearch(query).split(/\s+/).filter(Boolean)
  if(!words.length)return true
  const searchable=normalizeCatalogSearch(`${product.name} ${product.brand} ${product.category} ${product.description}`)
  return words.every(word=>searchable.includes(word))
}
