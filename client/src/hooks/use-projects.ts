import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, buildUrl, type InsertProject, type InsertProgressLog } from "@shared/routes";
import { z } from "zod";

// --- PROJECTS ---

export function useProjects() {
  return useQuery({
    queryKey: [api.projects.list.path],
    queryFn: async () => {
      const res = await fetch(api.projects.list.path);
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
      const res = await fetch(url);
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
    mutationFn: async (data: InsertProject) => {
      // Coerce numeric types explicitly
      const payload = {
        ...data,
        latitude: Number(data.latitude),
        longitude: Number(data.longitude),
        contractValue: Number(data.contractValue),
      };

      const res = await fetch(api.projects.create.path, {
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

export function useDeleteProject() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => {
      const url = buildUrl(api.projects.delete.path, { id });
      const res = await fetch(url, { method: api.projects.delete.method });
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
      const res = await fetch(url);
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

      const res = await fetch(url, {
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
