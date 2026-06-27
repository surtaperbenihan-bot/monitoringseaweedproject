
import { db } from "./db";
import {
  locations,
  projects,
  progressLogs,
  workItems,
  type Location,
  type InsertLocation,
  type Project,
  type InsertProject,
  type ProgressLog,
  type InsertProgressLog,
  type WorkItem,
  type InsertWorkItem,
  type ProjectAddendum,
  type InsertAddendum,
  projectAddendums,
  projectEvents,
  type ProjectEvent,
  type InsertProjectEvent,
} from "@shared/schema";
import { and, asc, desc, eq } from "drizzle-orm";

export interface IStorage {
  // Locations
  getLocations(): Promise<Location[]>;
  getLocation(id: number): Promise<Location | undefined>;
  createLocation(location: InsertLocation): Promise<Location>;
  updateLocation(id: number, updates: Partial<InsertLocation>): Promise<Location>;
  deleteLocation(id: number): Promise<void>;

  getProjects(): Promise<Project[]>;
  getProject(id: number): Promise<Project | undefined>;
  createProject(project: InsertProject): Promise<Project>;
  updateProject(id: number, updates: Partial<InsertProject>): Promise<Project>;
  deleteProject(id: number): Promise<void>;

  getProgressLogs(projectId: number): Promise<ProgressLog[]>;
  createProgressLog(log: InsertProgressLog): Promise<ProgressLog>;
  updateProgressLog(id: number, updates: Partial<InsertProgressLog>): Promise<ProgressLog>;
  deleteProgressLog(id: number): Promise<void>;

  getWorkItems(projectId: number): Promise<WorkItem[]>;
  createWorkItem(item: InsertWorkItem): Promise<WorkItem>;
  updateWorkItemProgress(id: number, progress: number, date?: string): Promise<WorkItem>;
  updateWorkItem(id: number, updates: Partial<InsertWorkItem>): Promise<WorkItem>;
  deleteWorkItem(id: number): Promise<void>;
  getAddendums(projectId: number): Promise<ProjectAddendum[]>;
  createAddendum(addendum: InsertAddendum): Promise<ProjectAddendum>;

  getProjectEvents(projectId: number, type?: string): Promise<ProjectEvent[]>;
  createProjectEvent(event: InsertProjectEvent): Promise<ProjectEvent>;
  deleteProjectEvent(id: number): Promise<void>;
}

export class DatabaseStorage implements IStorage {
  // --- LOCATIONS ---
  async getLocations(): Promise<Location[]> {
    return await db.select().from(locations).orderBy(asc(locations.name));
  }

  async getLocation(id: number): Promise<Location | undefined> {
    const [location] = await db.select().from(locations).where(eq(locations.id, id));
    return location;
  }

  async createLocation(insertLocation: InsertLocation): Promise<Location> {
    const [location] = await db.insert(locations).values(insertLocation).returning();
    return location;
  }

  async updateLocation(id: number, updates: Partial<InsertLocation>): Promise<Location> {
    const [location] = await db
      .update(locations)
      .set(updates)
      .where(eq(locations.id, id))
      .returning();
    return location;
  }

  async deleteLocation(id: number): Promise<void> {
    // Disassociate all projects that reference this location (set locationId to null)
    await db
      .update(projects)
      .set({ locationId: null })
      .where(eq(projects.locationId, id));
    // Now safely delete the location
    await db.delete(locations).where(eq(locations.id, id));
  }

  // --- PROJECTS ---
  async getProjects(): Promise<Project[]> {
    const allProjects = await db.select().from(projects);

    // Auto-transition: Upcoming → In Progress when today >= startDate
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const toUpdate = allProjects.filter((p) => {
      if ((p.status ?? "").trim().toLowerCase() !== "upcoming") return false;
      if (!p.startDate) return false;
      const start = new Date(`${p.startDate}T00:00:00`);
      return !isNaN(start.getTime()) && start <= today;
    });

    if (toUpdate.length > 0) {
      await Promise.all(
        toUpdate.map((p) =>
          db.update(projects).set({ status: "In Progress" }).where(eq(projects.id, p.id))
        )
      );
      // Apply the change in the returned array too
      toUpdate.forEach((p) => { p.status = "In Progress"; });
    }

    return allProjects;
  }

  async getProject(id: number): Promise<Project | undefined> {
    const [project] = await db.select().from(projects).where(eq(projects.id, id));
    return project;
  }

  async createProject(insertProject: InsertProject): Promise<Project> {
    // Only set original baseline values for kontraktual projects
    const isKontraktual = insertProject.category !== 'non-kontraktual';

    const [project] = await db.insert(projects).values({
      ...insertProject,
      // Initialize original values with current values (kontraktual only)
      originalContractValue: isKontraktual ? insertProject.contractValue : null,
      originalContractNumber: isKontraktual ? insertProject.contractNumber : null,
      originalEndDate: isKontraktual ? insertProject.endDate : null,
    }).returning();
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
      .orderBy(asc(progressLogs.date));
  }

  async createProgressLog(insertLog: InsertProgressLog): Promise<ProgressLog> {
    const [existingOnSameDate] = await db
      .select()
      .from(progressLogs)
      .where(
        and(
          eq(progressLogs.projectId, insertLog.projectId),
          eq(progressLogs.date, insertLog.date),
        ),
      )
      .orderBy(asc(progressLogs.id))
      .limit(1);

    let result: ProgressLog;

    if (existingOnSameDate) {
      const [updated] = await db
        .update(progressLogs)
        .set({
          plannedProgress: insertLog.plannedProgress,
          actualProgress: insertLog.actualProgress,
          comments: insertLog.comments,
        })
        .where(eq(progressLogs.id, existingOnSameDate.id))
        .returning();
      result = updated;
    } else {
      const [log] = await db.insert(progressLogs).values(insertLog).returning();
      result = log;
    }

    // Auto-update project status to "Done" when progress reaches 100%
    if (insertLog.actualProgress >= 100) {
      const project = await this.getProject(insertLog.projectId);
      if (project && project.status?.toLowerCase() !== 'done') {
        await db
          .update(projects)
          .set({ status: "Done" })
          .where(eq(projects.id, insertLog.projectId));
      }
    }

    return result;
  }

  async updateProgressLog(id: number, updates: Partial<InsertProgressLog>): Promise<ProgressLog> {
    const [log] = await db
      .update(progressLogs)
      .set(updates)
      .where(eq(progressLogs.id, id))
      .returning();
    return log;
  }

  async deleteProgressLog(id: number): Promise<void> {
    await db.delete(progressLogs).where(eq(progressLogs.id, id));
  }

  async getWorkItems(projectId: number): Promise<WorkItem[]> {
    return await db
      .select()
      .from(workItems)
      .where(eq(workItems.projectId, projectId))
      .orderBy(asc(workItems.startDate), asc(workItems.id));
  }

  async createWorkItem(insertItem: InsertWorkItem): Promise<WorkItem> {
    const [item] = await db.insert(workItems).values(insertItem).returning();
    return item;
  }

  async updateWorkItemProgress(id: number, progress: number, date?: string): Promise<WorkItem> {
    void date;
    const [updatedItem] = await db
      .update(workItems)
      .set({ currentProgress: progress })
      .where(eq(workItems.id, id))
      .returning();

    if (!updatedItem) throw new Error("Work item not found");

    return updatedItem;
  }

  async updateWorkItem(id: number, updates: Partial<InsertWorkItem>): Promise<WorkItem> {
    const [updatedItem] = await db
      .update(workItems)
      .set(updates)
      .where(eq(workItems.id, id))
      .returning();
    return updatedItem;
  }

  async deleteWorkItem(id: number): Promise<void> {
    await db.delete(workItems).where(eq(workItems.id, id));
  }

  async getAddendums(projectId: number): Promise<ProjectAddendum[]> {
    return await db
      .select()
      .from(projectAddendums)
      .where(eq(projectAddendums.projectId, projectId))
      .orderBy(desc(projectAddendums.date));
  }

  async createAddendum(addendum: InsertAddendum): Promise<ProjectAddendum> {
    // 0. Check if original fields are set (Backfill for legacy data)
    const existingProject = await this.getProject(addendum.projectId);
    if (existingProject && existingProject.originalContractValue === null) {
      await db
        .update(projects)
        .set({
          originalContractValue: existingProject.contractValue,
          originalContractNumber: existingProject.contractNumber,
          originalEndDate: existingProject.endDate,
        })
        .where(eq(projects.id, addendum.projectId));
    }

    // 1. Create the addendum record (History)
    const [newAddendum] = await db
      .insert(projectAddendums)
      .values(addendum)
      .returning();

    // 2. Update the Main Project with new details (Current State)
    await db
      .update(projects)
      .set({
        contractNumber: addendum.contractNumber,
        contractValue: addendum.contractValue,
        endDate: addendum.endDate, // Extend timeline
      })
      .where(eq(projects.id, addendum.projectId));

    // 3. Log this event
    await this.createProgressLog({
      projectId: addendum.projectId,
      date: new Date().toISOString(),
      plannedProgress: 0, // Placeholder, will rely on S-Curve re-calc
      actualProgress: 0, // Will be filled by latest actual
      comments: `Contract Addendum: ${addendum.description || 'No description'}`,
    });

    return newAddendum;
  }

  async getProjectEvents(projectId: number, type?: string): Promise<ProjectEvent[]> {
    if (type) {
      return await db
        .select()
        .from(projectEvents)
        .where(
          and(
            eq(projectEvents.projectId, projectId),
            eq(projectEvents.type, type),
          ),
        )
        .orderBy(desc(projectEvents.date));
    }
    return await db
      .select()
      .from(projectEvents)
      .where(eq(projectEvents.projectId, projectId))
      .orderBy(desc(projectEvents.date));
  }

  async createProjectEvent(event: InsertProjectEvent): Promise<ProjectEvent> {
    const [newEvent] = await db.insert(projectEvents).values(event).returning();
    return newEvent;
  }

  async deleteProjectEvent(id: number): Promise<void> {
    await db.delete(projectEvents).where(eq(projectEvents.id, id));
  }
}

export const storage = new DatabaseStorage();
