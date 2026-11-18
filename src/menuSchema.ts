import { z } from 'zod';

export const menuItemSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/, 'El id solo admite minúsculas, números y guiones'),
  name: z.string().trim().min(1),
  description: z.string().optional(),
  /** Precio en pesos (ej. 85 o 85.5). */
  price: z.number().min(0).max(100000),
  /** Desmarcar cuando el platillo se agote. */
  available: z.boolean().default(true),
});

export const categorySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1),
  /** A qué pantalla llegan estos pedidos. */
  station: z.enum(['cocina', 'barra']).default('cocina'),
  items: z.array(menuItemSchema).min(1),
});

export const menuSchema = z
  .object({
    currency: z.string().length(3).default('MXN'),
    categories: z.array(categorySchema).min(1),
  })
  .superRefine((menu, ctx) => {
    const seen = new Set<string>();
    for (const c of menu.categories)
      for (const i of c.items) {
        if (seen.has(i.id)) ctx.addIssue({ code: 'custom', message: `id de platillo repetido: ${i.id}` });
        seen.add(i.id);
      }
  });

export type Menu = z.infer<typeof menuSchema>;
export type MenuItem = z.infer<typeof menuItemSchema>;
