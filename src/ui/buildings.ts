import type { PlaceId } from '../engine/campus'

export const FLOOR = 4.4 // metres per storey
export const roofHeight = (id: PlaceId, floors: number) => floors * FLOOR + (id === 'hall' ? 11 : id === 'canteen' ? 5 : 3)
