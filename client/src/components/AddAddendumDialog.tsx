import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { insertAddendumSchema, type InsertAddendum, type Project } from "@shared/schema";
import { api, buildUrl } from "@shared/routes";
import { authFetch } from "@/lib/queryClient";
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, FileSignature } from "lucide-react";
import { z } from "zod";

// Formatted input helper (reused pattern)
const FormattedNumberInput = ({
    value,
    onChange,
    ...props
}: {
    value: string | number;
    onChange: (val: string) => void;
} & React.ComponentProps<typeof Input>) => {
    const [displayValue, setDisplayValue] = useState("");

    // Only update display value from prop if it's different to prevent cursor jumping
    // or simple implementation: update on blur or effect?
    // Let's stick to simple effect for now, might need refinement for seamless typing
    // Let's stick to simple effect for now, might need refinement for seamless typing
    useEffect(() => {
        if (value !== undefined && value !== null) {
            setDisplayValue(new Intl.NumberFormat("id-ID").format(Number(value)));
        }
    }, [value]);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        // Remove dots (thousand separators) and replace comma with dot for JS Number parsing
        let rawValue = e.target.value.replace(/\./g, "").replace(/,/g, ".");

        // Handle empty input or just "0"
        if (rawValue === "") {
            onChange("");
            setDisplayValue("");
            return;
        }

        if (!isNaN(Number(rawValue))) {
            onChange(rawValue);

            // Format for display
            setDisplayValue(new Intl.NumberFormat("id-ID").format(Number(rawValue)));
        }
    };

    return <Input {...props} value={displayValue} onChange={handleChange} />;
};

// Need to redefine FormattedNumberInput properly with imports inside component file


export default function AddAddendumDialog({ project }: { project: Project }) {
    const [open, setOpen] = useState(false);
    const [keepValue, setKeepValue] = useState(false);
    const { toast } = useToast();
    const queryClient = useQueryClient();

    // Schema for form - omitting projectId as we inject it
    const formSchema = insertAddendumSchema.omit({ projectId: true });
    type FormValues = z.infer<typeof formSchema>;

    const { register, handleSubmit, formState: { errors }, reset, setValue, watch } = useForm<FormValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            contractNumber: project.contractNumber ?? "-",
            contractValue: project.contractValue ?? 0,
            endDate: project.endDate ?? "",
            description: "",
            date: new Date().toISOString().split('T')[0], // Default today
        }
    });

    const createAddendum = useMutation({
        mutationFn: async (data: FormValues) => {
            const url = buildUrl(api.addendums.create.path, { id: project.id });
            const res = await authFetch(url, {
                method: api.addendums.create.method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(data),
            });
            if (!res.ok) throw new Error("Failed to create addendum");
            return res.json();
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: [api.projects.get.path] }); // Refresh project details
            queryClient.invalidateQueries({ queryKey: [api.addendums.list.path, project.id] }); // Refresh history

            toast({ title: "Success", description: "Contract Addendum created successfully." });
            setOpen(false);
            reset();
        },
        onError: (err) => {
            console.error(err);
            toast({
                title: "Error Saving Addendum",
                description: err.message || "Unknown error occurred. Check console.",
                variant: "destructive"
            });
        }
    });

    const onSubmit = (data: FormValues) => {
        createAddendum.mutate(data);
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="gap-2">
                    <FileSignature className="w-4 h-4" />
                    Addendum
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>Input Contract Addendum (CCO)</DialogTitle>
                </DialogHeader>

                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 mt-4">
                    <div className="space-y-2">
                        <Label htmlFor="date">Addendum Date</Label>
                        <Input id="date" type="date" {...register("date")} />
                        {errors.date && <p className="text-xs text-red-500">{errors.date.message}</p>}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="contractNumber">New Contract Number</Label>
                        <Input id="contractNumber" {...register("contractNumber")} />
                        {errors.contractNumber && <p className="text-xs text-red-500">{errors.contractNumber.message}</p>}
                    </div>

                    <div className="space-y-3">
                        <Label htmlFor="contractValue">New Contract Value (IDR)</Label>
                        <div className="flex items-center space-x-2 mb-2">
                            <Checkbox
                                id="keepValue"
                                checked={keepValue}
                                onCheckedChange={(checked) => {
                                    const isChecked = checked === true;
                                    setKeepValue(isChecked);
                                    if (isChecked && project.contractValue) {
                                        setValue("contractValue", project.contractValue);
                                    }
                                }}
                            />
                            <div className="grid gap-1.5 leading-none">
                                <label
                                    htmlFor="keepValue"
                                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                                >
                                    Tetap (Sama dengan nilai kontrak saat ini)
                                </label>
                            </div>
                        </div>

                        {!keepValue && (
                            <FormattedNumberInput
                                value={watch("contractValue")}
                                onChange={(val) => {
                                    const num = val === "" ? 0 : Number(val);
                                    setValue("contractValue", num);
                                }}
                            />
                        )}
                        {keepValue && (
                            <Input
                                disabled
                                value={new Intl.NumberFormat("id-ID").format(project.contractValue || 0)}
                                className="bg-muted text-muted-foreground"
                            />
                        )}
                        {errors.contractValue && <p className="text-xs text-red-500">{errors.contractValue.message}</p>}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="endDate">New Completion Date</Label>
                        <Input id="endDate" type="date" {...register("endDate")} />
                        {errors.endDate && <p className="text-xs text-red-500">{errors.endDate.message}</p>}
                    </div>

                    <div className="space-y-2">
                        <Label htmlFor="description">Justification / Notes</Label>
                        <Textarea
                            id="description"
                            placeholder="Reason for addendum (e.g. Design change, Force majeure)"
                            {...register("description")}
                        />
                    </div>

                    <div className="flex justify-end gap-3 pt-4">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                        <Button type="submit" disabled={createAddendum.isPending}>
                            {createAddendum.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Save Addendum
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
