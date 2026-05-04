import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertProgressLogSchema, type ProgressLog } from "@shared/schema";
import { useUpdateProgressLog } from "@/hooks/use-projects";
import { useToast } from "@/hooks/use-toast";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { z } from "zod";

const formSchema = insertProgressLogSchema.omit({ projectId: true }).partial().extend({
    date: z.string().min(1, "Date is required"),
    actualProgress: z.string().or(z.number()).transform(val => Number(val)),
    plannedProgress: z.string().or(z.number()).transform(val => Number(val)),
});

type FormValues = z.infer<typeof formSchema>;

interface EditProgressLogDialogProps {
    log: ProgressLog | null;
    open: boolean;
    onOpenChange: (open: boolean) => void;
    isNonKontraktual?: boolean;
}

export default function EditProgressLogDialog({ log, open, onOpenChange, isNonKontraktual = false }: EditProgressLogDialogProps) {
    const { toast } = useToast();
    const updateLog = useUpdateProgressLog();

    const form = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            date: "",
            plannedProgress: 0,
            actualProgress: 0,
            comments: "",
        },
    });

    useEffect(() => {
        if (log && open) {
            form.reset({
                date: new Date(log.date).toISOString().split('T')[0],
                plannedProgress: log.plannedProgress,
                actualProgress: log.actualProgress,
                comments: log.comments || "",
            });
        }
    }, [log, open, form]);

    const onSubmit = (data: FormValues) => {
        if (!log) return;

        updateLog.mutate({
            id: log.id,
            data: { ...data, projectId: log.projectId } as any
        }, {
            onSuccess: () => {
                toast({ title: "Success", description: "Progress log updated." });
                onOpenChange(false);
            },
            onError: (error) => {
                toast({ title: "Error", description: error.message, variant: "destructive" });
            }
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[425px]">
                <DialogHeader>
                    <DialogTitle>Edit Progress Log</DialogTitle>
                </DialogHeader>
                <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-4">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-2">
                            <Label htmlFor="date">Date</Label>
                            <Input id="date" type="date" {...form.register("date")} />
                            {form.formState.errors.date && <p className="text-xs text-red-500">{form.formState.errors.date.message}</p>}
                        </div>
                    </div>
                    {!isNonKontraktual && (
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="planned">Planned %</Label>
                                <Input id="planned" type="number" step="0.01" {...form.register("plannedProgress")} />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="actual">Actual %</Label>
                                <Input id="actual" type="number" step="0.01" {...form.register("actualProgress")} />
                            </div>
                        </div>
                    )}
                    <div className="space-y-2">
                        <Label htmlFor="comments">Comments</Label>
                        <Textarea id="comments" {...form.register("comments")} />
                    </div>
                    <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={updateLog.isPending}>
                            {updateLog.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Save Changes
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
