export const VALID_PESTS = ['Chinche', 'Isoca', 'Trips', 'Arañuela', 'Pulgón'] as const;

export type PestType = (typeof VALID_PESTS)[number];

export const MIN_PEST_COUNT = 0;
export const MAX_PEST_COUNT = 50;
export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
