import { z } from "zod";

/** Mirrors Prisma enums — use z.enum so `.parse()` output is strongly typed under NodeNext. */
export const TableShapeSchema = z.enum(["rectangle", "circle"]);
export const TableStatusSchema = z.enum(["available", "occupied", "reserved", "cleaning"]);

export const CreateTableBodySchema = z.object({
  tableName: z.string().min(1),
  section: z.string().optional().nullable(),
  capacity: z.number().int().positive(),
  posX: z.number(),
  posY: z.number(),
  shape: TableShapeSchema,
  sortOrder: z.number().int().optional(),
});

export const PatchTableBodySchema = z.object({
  tableName: z.string().min(1).optional(),
  section: z.string().optional().nullable(),
  capacity: z.number().int().positive().optional(),
  posX: z.number().optional(),
  posY: z.number().optional(),
  shape: TableShapeSchema.optional(),
  sortOrder: z.number().int().optional(),
});

export const TableIdParamSchema = z.object({ id: z.string().uuid() });

export const PatchTableStatusBodySchema = z.object({
  status: TableStatusSchema,
});

export const RepositionBodySchema = z.object({
  positions: z.array(z.object({ id: z.string().uuid(), posX: z.number(), posY: z.number() })).min(1),
});

export const BulkCreateTablesBodySchema = z.object({
  tables: z.array(CreateTableBodySchema).min(1),
});

export const TransferTableBodySchema = z.object({
  targetTableId: z.string().uuid(),
});
