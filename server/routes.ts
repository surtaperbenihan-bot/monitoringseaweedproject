
import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { insertProjectSchema, insertProgressLogSchema } from "@shared/schema";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Projects
  app.get(api.projects.list.path, async (req, res) => {
    const projects = await storage.getProjects();
    res.json(projects);
  });

  app.get(api.projects.get.path, async (req, res) => {
    const project = await storage.getProject(Number(req.params.id));
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }
    res.json(project);
  });

  app.post(api.projects.create.path, async (req, res) => {
    try {
      const input = api.projects.create.input.parse(req.body);
      const project = await storage.createProject(input);
      res.status(201).json(project);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.put(api.projects.update.path, async (req, res) => {
    try {
      const input = api.projects.update.input.parse(req.body);
      const project = await storage.updateProject(Number(req.params.id), input);
      if (!project) return res.status(404).json({ message: "Project not found" });
      res.json(project);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.delete(api.projects.delete.path, async (req, res) => {
    await storage.deleteProject(Number(req.params.id));
    res.status(204).send();
  });

  // Progress Logs
  app.get(api.progress.list.path, async (req, res) => {
    const logs = await storage.getProgressLogs(Number(req.params.id));
    // Sort by date ascending for charts
    logs.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    res.json(logs);
  });

  app.post(api.progress.create.path, async (req, res) => {
    try {
      const projectId = Number(req.params.id);
      const body = api.progress.create.input.parse(req.body);
      
      const log = await storage.createProgressLog({
        ...body,
        projectId,
      });
      
      // Also update the main project's current status if needed (optional optimization)
      // but let's stick to clean separation for now.
      
      res.status(201).json(log);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  // Seed Data
  await seedDatabase();

  return httpServer;
}

async function seedDatabase() {
  const projects = await storage.getProjects();
  if (projects.length === 0) {
    console.log("Seeding database...");
    
    // Project 1: MRT Jakarta Extension
    const p1 = await storage.createProject({
      name: "MRT Jakarta Phase 2A",
      description: "Extension of MRT Jakarta North-South line from Bundaran HI to Kota.",
      latitude: -6.1924,
      longitude: 106.8229, // Near Bundaran HI
      contractValue: 22500000000000, // IDR huge number
      startDate: "2024-01-01",
      endDate: "2027-12-31",
      status: "In Progress",
    });

    // Project 2: Bali Beach Conservation
    const p2 = await storage.createProject({
      name: "Bali Coastal Protection",
      description: "Construction of breakwaters and beach nourishment in Sanur.",
      latitude: -8.7063,
      longitude: 115.2626,
      contractValue: 50000000000,
      startDate: "2025-02-15",
      endDate: "2025-11-30",
      status: "In Progress",
    });

     // Project 3: IKN Government Complex
    const p3 = await storage.createProject({
      name: "IKN Government Complex Zone 1",
      description: "Core government building construction in new capital.",
      latitude: -0.9730,
      longitude: 116.7075,
      contractValue: 1500000000000,
      startDate: "2024-06-01",
      endDate: "2026-08-17",
      status: "In Progress",
    });

    // Seed progress for P1
    const logs = [
      { date: "2024-01-31", planned: 2, actual: 2 },
      { date: "2024-02-29", planned: 5, actual: 4.8 },
      { date: "2024-03-31", planned: 8, actual: 7.5 },
      { date: "2024-04-30", planned: 12, actual: 11.0 },
      { date: "2024-05-31", planned: 15, actual: 16.5 }, // Ahead!
      { date: "2024-06-30", planned: 18, actual: 19.0 },
    ];

    for (const log of logs) {
      await storage.createProgressLog({
        projectId: p1.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: "Routine update",
      });
    }

    console.log("Database seeded successfully.");
  }
}
