
import { pgTable, text, serial, integer, doublePrecision, date } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  contractValue: doublePrecision("contract_value").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  status: text("status").notNull().default("In Progress"), // In Progress, Completed, Delayed
});

export const progressLogs = pgTable("progress_logs", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull(),
  date: date("date").notNull(),
  plannedProgress: doublePrecision("planned_progress").notNull(), // 0-100
  actualProgress: doublePrecision("actual_progress").notNull(), // 0-100
  comments: text("comments"),
});

export const insertProjectSchema = createInsertSchema(projects).omit({ id: true });
export const insertProgressLogSchema = createInsertSchema(progressLogs).omit({ id: true });

export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;
export type ProgressLog = typeof progressLogs.$inferSelect;
export type InsertProgressLog = z.infer<typeof insertProgressLogSchema>;
