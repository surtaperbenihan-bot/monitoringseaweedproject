import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl } from "@shared/routes";
import { type InsertLocation, type InsertProject, type InsertProgressLog } from "@shared/schema";
import { authFetch } from "@/lib/queryClient";
import { z } from "zod";

// --- LOCATIONS ---

export function useLocations() {
  return useQuery({
    queryKey: [api.locations.list.path],
    queryFn: async () => {
      const res = await authFetch(api.locations.list.path);
      if (!res.ok) throw new Error("Failed to fetch locations");
      return api.locations.list.responses[200].parse(await res.json());
    },
  });
}

export function useCreateLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertLocation) => {
      const res = await authFetch(api.locations.create.path, {
        method: api.locations.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create location");
      }
      return api.locations.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.locations.list.path] });
    },
  });
}

export function useUpdateLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<InsertLocation> }) => {
      const url = buildUrl(api.locations.update.path, { id });
      const res = await authFetch(url, {
        method: api.locations.update.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to update location");
      }
      return api.locations.update.responses[200].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.locations.list.path] });
    },
  });
}

export function useDeleteLocation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.locations.delete.path, { id });
      const res = await authFetch(url, { method: api.locations.delete.method });
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to delete location");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.locations.list.path] });
    },
  });
}

// --- PROJECTS ---

export function useProjects() {
  return useQuery({
    queryKey: [api.projects.list.path],
    queryFn: async () => {
      const res = await authFetch(api.projects.list.path);
      if (!res.ok) throw new Error("Failed to fetch projects");
      const data = await res.json();
      // Handle Date strings from JSON
      return api.projects.list.responses[200].parse(data.map((p: any) => ({
        ...p,
        // Ensure dates are string for display if needed, or Date objects if schema expects them
        startDate: p.startDate,
        endDate: p.endDate
      })));
    },
  });
}

export function useProject(id: number) {
  return useQuery({
    queryKey: [api.projects.get.path, id],
    queryFn: async () => {
      const url = buildUrl(api.projects.get.path, { id });
      const res = await authFetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to fetch project");
      return api.projects.get.responses[200].parse(await res.json());
    },
    enabled: !!id,
  });
}

export function useCreateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: InsertProject & { workItems?: { name: string; weight: number }[] }) => {
      // Coerce numeric types explicitly
      const payload = {
        ...data,
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        contractValue: Number(data.contractValue),
        workItems: data.workItems?.map(item => ({
          ...item,
          weight: Number(item.weight),
          startDate: item.startDate,
          endDate: item.endDate
        }))
      };

      const res = await authFetch(api.projects.create.path, {
        method: api.projects.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to create project");
      }
      return api.projects.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
    },
  });
}

export function useUpdateProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<InsertProject> & { workItems?: { id?: number; name: string; weight: number; startDate?: string; endDate?: string }[] } }) => {
      const payload = {
        ...data,
        latitude: data.latitude ? Number(data.latitude) : undefined,
        longitude: data.longitude ? Number(data.longitude) : undefined,
        contractValue: data.contractValue ? Number(data.contractValue) : undefined,
        workItems: data.workItems?.map(item => ({
          ...item,
          weight: Number(item.weight),
          startDate: item.startDate,
          endDate: item.endDate
        }))
      };

      const url = buildUrl(api.projects.update.path, { id });
      const res = await authFetch(url, {
        method: api.projects.update.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to update project");
      }
      return api.projects.update.responses[200].parse(await res.json());
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
      queryClient.invalidateQueries({ queryKey: [api.projects.get.path, data.id] });
      queryClient.invalidateQueries({ queryKey: [api.workItems.list.path, data.id] });
    },
  });
}

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.projects.delete.path, { id });
      const res = await authFetch(url, { method: api.projects.delete.method });
      if (!res.ok) throw new Error("Failed to delete project");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
    },
  });
}

// --- PROGRESS LOGS ---

export function useProjectProgress(projectId: number) {
  return useQuery({
    queryKey: [api.progress.list.path, projectId],
    queryFn: async () => {
      const url = buildUrl(api.progress.list.path, { id: projectId });
      const res = await authFetch(url);
      if (!res.ok) throw new Error("Failed to fetch progress logs");
      return api.progress.list.responses[200].parse(await res.json());
    },
    enabled: !!projectId,
  });
}

export function useAddProgressLog(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: Omit<InsertProgressLog, "projectId">) => {
      const url = buildUrl(api.progress.create.path, { id: projectId });
      const payload = {
        ...data,
        plannedProgress: Number(data.plannedProgress),
        actualProgress: Number(data.actualProgress),
      };

      const res = await authFetch(url, {
        method: api.progress.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to add progress log");
      }
      return api.progress.create.responses[201].parse(await res.json());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.progress.list.path, projectId] });
    },
  });
}

export function useUpdateProgressLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<InsertProgressLog> }) => {
      const payload = {
        ...data,
        plannedProgress: data.plannedProgress ? Number(data.plannedProgress) : undefined,
        actualProgress: data.actualProgress ? Number(data.actualProgress) : undefined,
      };

      const url = buildUrl(api.progress.update.path, { id });
      const res = await authFetch(url, {
        method: api.progress.update.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message || "Failed to update progress log");
      }
      return api.progress.update.responses[200].parse(await res.json());
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: [api.progress.list.path, data.projectId] });
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
    },
  });
}

export function useDeleteProgressLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, projectId }: { id: number; projectId: number }) => {
      const url = buildUrl(api.progress.delete.path, { id });
      const res = await authFetch(url, { method: api.progress.delete.method });
      if (!res.ok) throw new Error("Failed to delete progress log");
      return projectId;
    },
    onSuccess: (projectId) => {
      queryClient.invalidateQueries({ queryKey: [api.progress.list.path, projectId] });
      queryClient.invalidateQueries({ queryKey: [api.projects.list.path] });
    },
  });
}

// --- WORK ITEMS ---

export function useWorkItems(projectId: number) {
  return useQuery({
    queryKey: [api.workItems.list.path, projectId],
    queryFn: async () => {
      const url = buildUrl(api.workItems.list.path, { id: projectId });
      const res = await authFetch(url);
      if (!res.ok) throw new Error("Failed to fetch work items");
      const data = await res.json();
      return api.workItems.list.responses[200].parse(data);
    },
    enabled: !!projectId,
  });
}

// --- PROJECT EVENTS (Timeline) ---

export function useProjectEvents(projectId: number, type?: string) {
  return useQuery({
    queryKey: [api.events.list.path, projectId, type],
    queryFn: async () => {
      let url = buildUrl(api.events.list.path, { id: projectId });
      if (type) url += `?type=${encodeURIComponent(type)}`;
      const res = await authFetch(url);
      if (!res.ok) throw new Error("Failed to fetch project events");
      return res.json();
    },
    enabled: !!projectId,
  });
}

export function useCreateEvent(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (data: { type: string; title: string; description?: string; metadata?: string; date: string }) => {
      const url = buildUrl(api.events.create.path, { id: projectId });
      const res = await authFetch(url, {
        method: api.events.create.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Failed to create event");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.events.list.path, projectId] });
    },
  });
}

export function useDeleteEvent(projectId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.events.delete.path, { id });
      const res = await authFetch(url, { method: api.events.delete.method });
      if (!res.ok) throw new Error("Failed to delete event");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [api.events.list.path, projectId] });
    },
  });
}
