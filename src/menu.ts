import raw from '../content/menu.json';
import { menuSchema } from './menuSchema';

export const menu = menuSchema.parse(raw);
