
import { db } from "./db";
import {
  projects,
  progressLogs,
  type Project,
  type InsertProject,
  type ProgressLog,
  type InsertProgressLog,
} from "@shared/schema";
import { eq, desc } from "drizzle-orm";

export interface IStorage {
  getProjects(): Promise<Project[]>;
  getProject(id: number): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: number, updates: Partial<InsertProject>): Promise<Project>;
  deleteProject(id: number): Promise<void>;

  getProgressLogs(projectId: number): Promise<ProgressLog[]>;
  createProgressLog(log: InsertProgressLog): Promise<ProgressLog>;
}

export class DatabaseStorage implements IStorage {
  async getProjects(): Promise<Project[]> {
    return await db.select().from(projects);
  }

  async getProject(id: number): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async createProject(insertProject: InsertProject): Promise<Project> {
    const [project] = await db.insert(projects).values(insertProject).returning();
    return project;
  }

  async updateProject(id: number, updates: Partial<InsertProject>): Promise<Project> {
    const [project] = await db
      .update(projects)
      .set(updates)
      .where(eq(projects.id, id))
      .returning();
    return project;
  }

  async deleteProject(id: number): Promise<void> {
    await db.delete(projects).where(eq(projects.id, id));
  }

  async getProgressLogs(projectId: number): Promise<ProgressLog[]> {
    return await db
      .select()
      .from(progressLogs)
      .where(eq(progressLogs.projectId, projectId))
      .orderBy(desc(progressLogs.date)); // Most recent first, or asc for chart? Chart usually needs ASC.
      // Let's sort in the route or frontend if needed, but DB usually easiest.
      // Actually for S-Curve, ASC date is better.
      // Let's return default order or simple select, I'll update to asc date for charts.
  }

  async createProgressLog(insertLog: InsertProgressLog): Promise<ProgressLog> {
    const [log] = await db.insert(progressLogs).values(insertLog).returning();
    return log;
  }
}

export const storage = new DatabaseStorage();
