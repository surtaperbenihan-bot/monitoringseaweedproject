import {
  pgTable,
  text,
  serial,
  doublePrecision,
  integer,
  index,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

// Master locations table — one location can have many projects
export const locations = pgTable("locations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  address: text("address"),
  // Geometry (GeoJSON) for polygon area
  geometry: text("geometry"),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  address: text("address"),

  // Reference to master location (nullable for backward compat with existing projects)
  locationId: integer("location_id").references(() => locations.id),

  // Category: 'kontraktual' or 'non-kontraktual'
  category: text("category").notNull().default("kontraktual"),

  // Contract fields (required for kontraktual, optional for non-kontraktual)
  contractValue: doublePrecision("contract_value"),
  vendorName: text("vendor_name").default("-"),
  contractNumber: text("contract_number").default("-"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  status: text("status").notNull().default("In Progress"), // Upcoming, In Progress, Done, Delayed

  // Track Original Contract (Baseline) - for kontraktual only
  originalContractValue: doublePrecision("original_contract_value"),
  originalContractNumber: text("original_contract_number"),
  originalEndDate: text("original_end_date"),

  // Geometry (GeoJSON) for polygon area
  geometry: text("geometry"),

  // Project theme for categorization/symbology
  projectTheme: text("project_theme"),
});

export const progressLogs = pgTable(
  "progress_logs",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    plannedProgress: doublePrecision("planned_progress").notNull(), // 0-100
    actualProgress: doublePrecision("actual_progress").notNull(), // 0-100
    comments: text("comments"),
  },
  (table) => ({
    projectIdx: index("progress_logs_project_id_idx").on(table.projectId),
  }),
);

export const workItems = pgTable(
  "work_items",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    weight: doublePrecision("weight").notNull(), // percentage (0-100)
    startDate: text("start_date"),
    endDate: text("end_date"),
    currentProgress: doublePrecision("current_progress").notNull().default(0),
  },
  (table) => ({
    projectIdx: index("work_items_project_id_idx").on(table.projectId),
  }),
);

export const projectAddendums = pgTable(
  "project_addendums",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    contractNumber: text("contract_number").notNull(),
    contractValue: doublePrecision("contract_value").notNull(),
    endDate: text("end_date").notNull(), // New completion date
    description: text("description"), // Justification
    date: text("date").notNull(), // Date of addendum
  },
  (table) => ({
    projectIdx: index("project_addendums_project_id_idx").on(table.projectId),
  }),
);

export const projectEvents = pgTable(
  "project_events",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // "progress_update" | "addendum" | "status_change" | "milestone" | "note" | "work_item_complete"
    title: text("title").notNull(),
    description: text("description"),
    metadata: text("metadata"), // JSON string for type-specific data
    date: text("date").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => ({
    projectIdx: index("project_events_project_id_idx").on(table.projectId),
  }),
);

export const insertLocationSchema = createInsertSchema(locations).omit({ id: true });
export const insertProjectSchema = createInsertSchema(projects).omit({ id: true });
export const insertProgressLogSchema = createInsertSchema(progressLogs).omit({ id: true });
export const insertWorkItemSchema = createInsertSchema(workItems).omit({ id: true });
export const insertAddendumSchema = createInsertSchema(projectAddendums).omit({ id: true });
export const insertProjectEventSchema = createInsertSchema(projectEvents).omit({ id: true });

export type Location = typeof locations.$inferSelect;
export type InsertLocation = z.infer<typeof insertLocationSchema>;
export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type ProgressLog = typeof progressLogs.$inferSelect;
export type InsertProgressLog = z.infer<typeof insertProgressLogSchema>;
export type WorkItem = typeof workItems.$inferSelect;
export type InsertWorkItem = z.infer<typeof insertWorkItemSchema>;
export type ProjectAddendum = typeof projectAddendums.$inferSelect;
export type InsertAddendum = z.infer<typeof insertAddendumSchema>;
export type ProjectEvent = typeof projectEvents.$inferSelect;
export type InsertProjectEvent = z.infer<typeof insertProjectEventSchema>;
