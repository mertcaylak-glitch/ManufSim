/** The Turkish dictionary, one file for each module. Key: English text with "#" for numbers and "@" for a material name (see ../key.ts). */
const files = import.meta.glob<Record<string, string>>('./*.json', { eager: true, import: 'default' });
export default Object.assign({}, ...Object.values(files)) as Record<string, string>;
