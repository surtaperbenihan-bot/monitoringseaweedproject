
import type { Express } from "express";
import type { Server } from "http";
import { storage } from "./storage";
import { api } from "@shared/routes";
import { z } from "zod";
import { insertLocationSchema, insertProjectSchema, insertProgressLogSchema } from "@shared/schema";
import { loginHandler, verifyHandler, verifyPasswordHandler, refreshHandler } from "./auth";
import { aiChatHandler } from "./ai";

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Auth routes (no token required for login/verify; refresh requires valid token but is whitelisted in middleware)
  app.post("/api/auth/login", loginHandler);
  app.post("/api/auth/verify", verifyHandler);
  app.post("/api/auth/verify-password", verifyPasswordHandler);
  app.post("/api/auth/refresh", refreshHandler);

  // AI Voice Assistant route
  app.post("/api/ai/chat", aiChatHandler);

  // ============ LOCATIONS ============
  app.get(api.locations.list.path, async (req, res) => {
    const locations = await storage.getLocations();
    res.json(locations);
  });

  app.get(api.locations.get.path, async (req, res) => {
    const location = await storage.getLocation(Number(req.params.id));
    if (!location) {
      return res.status(404).json({ message: "Location not found" });
    }
    res.json(location);
  });

  app.post(api.locations.create.path, async (req, res) => {
    try {
      const input = api.locations.create.input.parse(req.body);
      const location = await storage.createLocation(input);
      res.status(201).json(location);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.put(api.locations.update.path, async (req, res) => {
    try {
      const input = api.locations.update.input.parse(req.body);
      const location = await storage.updateLocation(Number(req.params.id), input);
      if (!location) return res.status(404).json({ message: "Location not found" });
      res.json(location);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.delete(api.locations.delete.path, async (req, res) => {
    try {
      await storage.deleteLocation(Number(req.params.id));
      res.status(204).send();
    } catch (err: any) {
      return res.status(400).json({ message: err.message || "Cannot delete location" });
    }
  });

  // ============ PROJECTS ============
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
      const { workItems, ...projectData } = input;

      // If locationId is provided, auto-fill coordinates from location master
      if (projectData.locationId) {
        const location = await storage.getLocation(projectData.locationId);
        if (location) {
          projectData.latitude = location.latitude;
          projectData.longitude = location.longitude;
          projectData.address = location.address || projectData.address;
          projectData.geometry = location.geometry || projectData.geometry;
        }
      }

      const project = await storage.createProject(projectData);

      if (workItems && workItems.length > 0) {
        for (const item of workItems) {
          await storage.createWorkItem({
            ...item,
            projectId: project.id,
          });
        }
      }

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
      const { workItems: inputWorkItems, ...projectUpdates } = input;

      // If locationId is being updated, auto-fill coordinates from location master
      if (projectUpdates.locationId) {
        const location = await storage.getLocation(projectUpdates.locationId);
        if (location) {
          projectUpdates.latitude = location.latitude;
          projectUpdates.longitude = location.longitude;
          projectUpdates.address = location.address || projectUpdates.address;
          projectUpdates.geometry = location.geometry || projectUpdates.geometry;
        }
      }

      const project = await storage.updateProject(Number(req.params.id), projectUpdates);

      if (!project) return res.status(404).json({ message: "Project not found" });

      if (inputWorkItems) {
        const projectId = project.id;
        const currentItems = await storage.getWorkItems(projectId);

        // 1. Identify items to delete (in DB but not in input)
        const inputIds = new Set(inputWorkItems.map(i => i.id).filter(Boolean));
        const itemsToDelete = currentItems.filter(i => !inputIds.has(i.id));

        for (const item of itemsToDelete) {
          await storage.deleteWorkItem(item.id);
        }

        // 2. Create or Update items
        for (const item of inputWorkItems) {
          if (item.id) {
            // Update existing
            await storage.updateWorkItem(item.id, {
              name: item.name,
              weight: item.weight,
              startDate: item.startDate,
              endDate: item.endDate
            });
          } else {
            // Create new
            await storage.createWorkItem({
              ...item,
              projectId,
              currentProgress: 0
            });
          }
        }
      }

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
    logs.sort((a, b) => {
      const dateDelta = new Date(a.date).getTime() - new Date(b.date).getTime();
      if (dateDelta !== 0) return dateDelta;
      return a.id - b.id;
    });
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

      // Auto-generate timeline event
      await storage.createProjectEvent({
        projectId,
        type: "progress_update",
        title: `Progress Update`,
        description: `Planned: ${body.plannedProgress}% | Actual: ${body.actualProgress}%${body.comments ? ` — ${body.comments}` : ''}`,
        metadata: JSON.stringify({ plannedProgress: body.plannedProgress, actualProgress: body.actualProgress }),
        date: body.date,
        createdAt: new Date().toISOString(),
      });

      res.status(201).json(log);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });


  app.put("/api/progress/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const updates = insertProgressLogSchema.partial().parse(req.body);
      const log = await storage.updateProgressLog(id, updates);
      res.json(log);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.delete("/api/progress/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      await storage.deleteProgressLog(id);
      res.status(204).end();
    } catch (err) {
      throw err;
    }
  });

  // Work Items
  app.get(api.workItems.list.path, async (req, res) => {
    const items = await storage.getWorkItems(Number(req.params.id));
    res.json(items);
  });

  app.patch(api.workItems.update.path, async (req, res) => {
    try {
      const { progress, date } = api.workItems.update.input.parse(req.body);
      const updatedItem = await storage.updateWorkItemProgress(Number(req.params.id), progress, date);
      res.json(updatedItem);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      // Assuming item not found throws error
      res.status(404).json({ message: "Work item not found or update failed" });
    }
  });

  // Addendums
  app.get(api.addendums.list.path, async (req, res) => {
    const addendums = await storage.getAddendums(Number(req.params.id));
    res.json(addendums);
  });

  app.post(api.addendums.create.path, async (req, res) => {
    try {
      const input = api.addendums.create.input.parse(req.body);
      const projectId = Number(req.params.id);
      const addendum = await storage.createAddendum({
        ...input,
        projectId,
      });

      // Auto-generate timeline event for addendum
      await storage.createProjectEvent({
        projectId,
        type: "addendum",
        title: `Addendum: ${input.contractNumber}`,
        description: input.description || `Contract updated. New end date: ${input.endDate}`,
        metadata: JSON.stringify({ contractNumber: input.contractNumber, contractValue: input.contractValue, endDate: input.endDate }),
        date: input.date,
        createdAt: new Date().toISOString(),
      });

      res.status(201).json(addendum);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  // Project Events (Timeline)
  app.get(api.events.list.path, async (req, res) => {
    const type = req.query.type as string | undefined;
    const events = await storage.getProjectEvents(Number(req.params.id), type);
    res.json(events);
  });

  app.post(api.events.create.path, async (req, res) => {
    try {
      const input = api.events.create.input.parse(req.body);
      const event = await storage.createProjectEvent({
        ...input,
        projectId: Number(req.params.id),
        createdAt: new Date().toISOString(),
      });
      res.status(201).json(event);
    } catch (err) {
      if (err instanceof z.ZodError) {
        return res.status(400).json({ message: err.errors[0].message });
      }
      throw err;
    }
  });

  app.delete(api.events.delete.path, async (req, res) => {
    await storage.deleteProjectEvent(Number(req.params.id));
    res.status(204).send();
  });

  // Seed Data
  await seedDatabase();

  return httpServer;
}

async function seedDatabase() {
  const projects = await storage.getProjects();
  if (projects.length === 0) {
    console.log("Seeding database...");

    // Project 1: MRT Jakarta Extension (In Progress - Ahead of Schedule)
    const p1 = await storage.createProject({
      name: "MRT Jakarta Phase 2A",
      description: "Extension of MRT Jakarta North-South line from Bundaran HI to Kota. Includes 6 new stations: Harmoni, Sawah Besar, Mangga Besar, Glodok, Kota, and Kampung Bandan.",
      latitude: -6.1924,
      longitude: 106.8229,
      contractValue: 22500000000000,
      vendorName: "PT MRT Jakarta (Perseroda)",
      contractNumber: "MRT-2A-CP201",
      startDate: "2024-06-01",
      endDate: "2027-12-31",
      status: "In Progress",
    });

    // Project 2: Bali Coastal Protection (In Progress - On Track)
    const p2 = await storage.createProject({
      name: "Bali Coastal Protection",
      description: "Construction of breakwaters and beach nourishment in Sanur area. Includes 2.5 km of coastal protection infrastructure and environmental restoration.",
      latitude: -8.7063,
      longitude: 115.2626,
      contractValue: 85000000000,
      vendorName: "PT Waskita Karya (Persero) Tbk",
      contractNumber: "WIKA-BALI-002",
      startDate: "2025-01-15",
      endDate: "2026-06-30",
      status: "In Progress",
    });

    // Project 3: IKN Government Complex (In Progress - Delayed)
    const p3 = await storage.createProject({
      name: "IKN Government Complex Zone 1",
      description: "Core government building construction in the new capital Nusantara. Includes Presidential Palace, Ministry buildings, and supporting infrastructure.",
      latitude: -0.9730,
      longitude: 116.7075,
      contractValue: 1500000000000,
      vendorName: "PT Pembangunan Perumahan (Persero) Tbk",
      contractNumber: "IKN-GOV-Z1-2024",
      startDate: "2024-03-01",
      endDate: "2026-08-17",
      status: "Delayed",
    });

    // Project 4: Surabaya Flyover (Done)
    const p4 = await storage.createProject({
      name: "Surabaya Ahmad Yani Flyover",
      description: "Construction of 1.2 km flyover at Ahmad Yani intersection to reduce traffic congestion. Completed ahead of schedule.",
      latitude: -7.3291,
      longitude: 112.7510,
      contractValue: 320000000000,
      vendorName: "PT Wijaya Karya (Persero) Tbk",
      contractNumber: "SUB-FLY-AY-05",
      startDate: "2024-01-15",
      endDate: "2025-01-15",
      status: "Done",
    });

    // Project 5: Bandung Water Treatment (In Progress - Slightly Behind)
    const p5 = await storage.createProject({
      name: "Bandung Water Treatment Plant",
      description: "New water treatment facility with capacity of 500 liters/second to serve North Bandung area. Includes distribution pipeline network.",
      latitude: -6.8656,
      longitude: 107.6162,
      contractValue: 175000000000,
      vendorName: "PT Adhi Karya (Persero) Tbk",
      contractNumber: "BDG-WTP-N1",
      startDate: "2025-03-01",
      endDate: "2026-09-30",
      status: "In Progress",
    });

    // Progress logs for Project 1: MRT Jakarta (Ahead of Schedule)
    const p1Logs = [
      { date: "2024-06-30", planned: 2, actual: 2.5, comment: "Site preparation completed ahead of schedule" },
      { date: "2024-07-31", planned: 4, actual: 5.0, comment: "Foundation work progressing well" },
      { date: "2024-08-31", planned: 6, actual: 7.5, comment: "Piling work 90% complete" },
      { date: "2024-09-30", planned: 9, actual: 11.0, comment: "Station excavation started" },
      { date: "2024-10-31", planned: 12, actual: 14.5, comment: "Tunnel boring machine deployed" },
      { date: "2024-11-30", planned: 15, actual: 18.0, comment: "30% tunnel completion" },
      { date: "2024-12-31", planned: 18, actual: 21.5, comment: "Year-end milestone exceeded" },
      { date: "2025-01-23", planned: 20, actual: 24.0, comment: "Q1 2025 progress excellent" },
    ];

    // Progress logs for Project 2: Bali Coastal (On Track)
    const p2Logs = [
      { date: "2025-01-31", planned: 5, actual: 5.2, comment: "Initial survey and permits obtained" },
      { date: "2025-02-28", planned: 10, actual: 9.8, comment: "Material procurement in progress" },
      { date: "2025-03-31", planned: 15, actual: 15.5, comment: "Breakwater foundation started" },
      { date: "2025-04-30", planned: 22, actual: 21.0, comment: "Rock placement 40% complete" },
      { date: "2025-05-31", planned: 28, actual: 27.5, comment: "Dry season work accelerated" },
      { date: "2025-06-30", planned: 35, actual: 35.0, comment: "On schedule mid-year" },
      { date: "2025-07-31", planned: 42, actual: 42.2, comment: "Beach nourishment started" },
      { date: "2025-08-31", planned: 50, actual: 49.0, comment: "Slight weather delays" },
      { date: "2025-09-30", planned: 58, actual: 57.5, comment: "Recovery plan in action" },
      { date: "2025-10-31", planned: 65, actual: 65.8, comment: "Back on track" },
      { date: "2025-11-30", planned: 72, actual: 72.0, comment: "Environmental monitoring positive" },
      { date: "2025-12-31", planned: 78, actual: 78.5, comment: "Year-end target achieved" },
      { date: "2026-01-23", planned: 82, actual: 82.0, comment: "Final phase preparation" },
    ];

    // Progress logs for Project 3: IKN (Delayed)
    const p3Logs = [
      { date: "2024-03-31", planned: 3, actual: 2.0, comment: "Initial mobilization challenges" },
      { date: "2024-04-30", planned: 6, actual: 4.5, comment: "Access road improvements needed" },
      { date: "2024-05-31", planned: 9, actual: 6.0, comment: "Material supply chain issues" },
      { date: "2024-06-30", planned: 12, actual: 8.5, comment: "Rainy season impact" },
      { date: "2024-07-31", planned: 16, actual: 11.0, comment: "Recovery plan initiated" },
      { date: "2024-08-31", planned: 20, actual: 14.5, comment: "Additional workforce deployed" },
      { date: "2024-09-30", planned: 24, actual: 18.0, comment: "Gradual improvement" },
      { date: "2024-10-31", planned: 28, actual: 22.0, comment: "Foundation work accelerated" },
      { date: "2024-11-30", planned: 32, actual: 26.5, comment: "Still behind schedule" },
      { date: "2024-12-31", planned: 36, actual: 30.0, comment: "Year-end review conducted" },
      { date: "2025-01-23", planned: 40, actual: 33.0, comment: "Mitigation plan under review" },
    ];

    // Progress logs for Project 4: Surabaya Flyover (Completed)
    const p4Logs = [
      { date: "2024-01-31", planned: 5, actual: 6.0, comment: "Fast-track commencement" },
      { date: "2024-02-29", planned: 12, actual: 14.0, comment: "Pier construction started" },
      { date: "2024-03-31", planned: 20, actual: 23.0, comment: "Good weather conditions" },
      { date: "2024-04-30", planned: 30, actual: 34.0, comment: "Steel structure arrives" },
      { date: "2024-05-31", planned: 42, actual: 47.0, comment: "Beam installation in progress" },
      { date: "2024-06-30", planned: 55, actual: 60.0, comment: "Deck casting 50% done" },
      { date: "2024-07-31", planned: 68, actual: 72.0, comment: "Pavement work started" },
      { date: "2024-08-31", planned: 80, actual: 84.0, comment: "Railing installation" },
      { date: "2024-09-30", planned: 90, actual: 93.0, comment: "Electrical and lighting" },
      { date: "2024-10-31", planned: 97, actual: 98.0, comment: "Final inspections" },
      { date: "2024-11-30", planned: 100, actual: 100.0, comment: "Project completed - Grand opening" },
    ];

    // Progress logs for Project 5: Bandung Water (Slightly Behind)
    const p5Logs = [
      { date: "2025-03-31", planned: 4, actual: 3.5, comment: "Land clearing in progress" },
      { date: "2025-04-30", planned: 8, actual: 7.0, comment: "Permit delay resolved" },
      { date: "2025-05-31", planned: 13, actual: 11.0, comment: "Foundation excavation" },
      { date: "2025-06-30", planned: 18, actual: 15.5, comment: "Concrete work started" },
      { date: "2025-07-31", planned: 24, actual: 20.0, comment: "Tank construction 30% done" },
      { date: "2025-08-31", planned: 30, actual: 25.5, comment: "Equipment procurement delay" },
      { date: "2025-09-30", planned: 36, actual: 31.0, comment: "Recovery measures implemented" },
      { date: "2025-10-31", planned: 42, actual: 37.5, comment: "Pipeline installation started" },
      { date: "2025-11-30", planned: 48, actual: 44.0, comment: "Catching up gradually" },
      { date: "2025-12-31", planned: 54, actual: 50.0, comment: "Year-end assessment" },
      { date: "2026-01-23", planned: 58, actual: 54.0, comment: "Additional resources allocated" },
    ];

    // Insert all progress logs
    for (const log of p1Logs) {
      await storage.createProgressLog({
        projectId: p1.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: log.comment,
      });
    }

    for (const log of p2Logs) {
      await storage.createProgressLog({
        projectId: p2.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: log.comment,
      });
    }

    for (const log of p3Logs) {
      await storage.createProgressLog({
        projectId: p3.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: log.comment,
      });
    }

    for (const log of p4Logs) {
      await storage.createProgressLog({
        projectId: p4.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: log.comment,
      });
    }

    for (const log of p5Logs) {
      await storage.createProgressLog({
        projectId: p5.id,
        date: log.date,
        plannedProgress: log.planned,
        actualProgress: log.actual,
        comments: log.comment,
      });
    }

    console.log("Database seeded successfully with 5 projects and progress data.");
  }
}
