export enum PlaceType {
  MUSEUM = 'museum',
  MONUMENT = 'monument',
  GARDEN = 'garden',
  ILLUSTRIUM = 'illustrium',
}

export const PLACE_TYPES: Record<PlaceType, { label: string; hint: string }> = {
  [PlaceType.MUSEUM]: { label: 'Museums', hint: 'Musées de France and other museums' },
  [PlaceType.MONUMENT]: { label: 'Monuments', hint: 'Historic monuments open to visitors' },
  [PlaceType.GARDEN]: { label: 'Gardens', hint: 'Jardins remarquables' },
  [PlaceType.ILLUSTRIUM]: { label: 'Famous homes', hint: 'Maisons des Illustres' },
}
