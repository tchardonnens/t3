export enum PlaceType {
  MUSEUM = 'museum',
  MONUMENT = 'monument',
  GARDEN = 'garden',
  ILLUSTRIUM = 'illustrium',
}

export const PLACE_TYPES: Record<PlaceType, { label: string; icon: string; hint: string }> = {
  [PlaceType.MUSEUM]: { label: 'Museums', icon: '🏛️', hint: 'Musées de France and other museums' },
  [PlaceType.MONUMENT]: { label: 'Monuments', icon: '🏰', hint: 'Historic monuments open to visitors' },
  [PlaceType.GARDEN]: { label: 'Gardens', icon: '🌷', hint: 'Jardins remarquables' },
  [PlaceType.ILLUSTRIUM]: { label: 'Famous homes', icon: '🖋️', hint: 'Maisons des Illustres' },
}
