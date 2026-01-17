import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertProgressLogSchema, type InsertProgressLog } from "@shared/schema";
import { useAddProgressLog } from "@/hooks/use-projects";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, TrendingUp } from "lucide-react";
import { z } from "zod";

// Extend schema for form coercion
const formSchema = insertProgressLogSchema.omit({ projectId: true }).extend({
  plannedProgress: z.string().or(z.number()).transform(val => Number(val)),
  actualProgress: z.string().or(z.number()).transform(val => Number(val)),
});

type FormValues = z.infer<typeof formSchema>;

export default function AddProgressLogDialog({ projectId }: { projectId: number }) {
  const [open, setOpen] = useState(false);
  const { toast } = useToast();
  const addLog = useAddProgressLog(projectId);
  
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      date: new Date().toISOString().split('T')[0], // Today YYYY-MM-DD
      plannedProgress: 0,
      actualProgress: 0,
    },
  });

  const onSubmit = (data: FormValues) => {
    addLog.mutate(data as Omit<InsertProgressLog, "projectId">, {
      onSuccess: () => {
        toast({ title: "Success", description: "Progress log added." });
        setOpen(false);
        form.reset();
      },
      onError: (error) => {
        toast({ title: "Error", description: error.message, variant: "destructive" });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <TrendingUp className="w-4 h-4" />
          Update Progress
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Update Progress</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 mt-4">
          <div className="space-y-2">
            <Label htmlFor="date">Date</Label>
            <Input id="date" type="date" {...form.register("date")} />
            {form.formState.errors.date && (
              <p className="text-sm text-red-500">{form.formState.errors.date.message}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="planned">Planned %</Label>
              <Input 
                id="planned" 
                type="number" 
                step="0.01" 
                min="0" 
                max="100" 
                {...form.register("plannedProgress")} 
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="actual">Actual %</Label>
              <Input 
                id="actual" 
                type="number" 
                step="0.01" 
                min="0" 
                max="100" 
                {...form.register("actualProgress")} 
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="comments">Comments</Label>
            <Textarea id="comments" {...form.register("comments")} placeholder="Blockers, achievements, etc." />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={addLog.isPending}>
              {addLog.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Save Update
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
