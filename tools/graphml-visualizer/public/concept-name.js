export const conceptNameKey = name => String(name ?? '').trim().toUpperCase().replace(/[\s_-]+/g, '_');
