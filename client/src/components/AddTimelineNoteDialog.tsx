import { useState } from "react";
import { useCreateEvent } from "@/hooks/use-projects";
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
import { Loader2, MessageSquarePlus } from "lucide-react";

export default function AddTimelineNoteDialog({ projectId }: { projectId: number }) {
    const [open, setOpen] = useState(false);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
    const { toast } = useToast();
    const createEvent = useCreateEvent(projectId);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!title.trim()) {
            toast({ title: "Error", description: "Judul catatan wajib diisi.", variant: "destructive" });
            return;
        }
        createEvent.mutate(
            {
                type: "note",
                title: title.trim(),
                description: description.trim() || undefined,
                date,
            },
            {
                onSuccess: () => {
                    toast({ title: "Berhasil", description: "Catatan berhasil ditambahkan ke timeline." });
                    setOpen(false);
                    setTitle("");
                    setDescription("");
                    setDate(new Date().toISOString().split("T")[0]);
                },
                onError: (err) => {
                    toast({
                        title: "Error",
                        description: err.message || "Gagal menambahkan catatan.",
                        variant: "destructive",
                    });
                },
            }
        );
    };

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
                <Button size="sm" variant="outline" className="gap-2">
                    <MessageSquarePlus className="w-4 h-4" />
                    <span className="hidden sm:inline">Catatan</span>
                </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-[450px]">
                <DialogHeader>
                    <DialogTitle>Tambah Catatan Timeline</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4 mt-4">
                    <div className="space-y-2">
                        <Label htmlFor="note-date">Tanggal</Label>
                        <Input
                            id="note-date"
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="note-title">Judul *</Label>
                        <Input
                            id="note-title"
                            placeholder="Contoh: Rapat koordinasi lapangan"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </div>
                    <div className="space-y-2">
                        <Label htmlFor="note-desc">Keterangan</Label>
                        <Textarea
                            id="note-desc"
                            placeholder="Detail catatan (opsional)"
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            rows={3}
                        />
                    </div>
                    <div className="flex justify-end gap-3 pt-2">
                        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                            Batal
                        </Button>
                        <Button type="submit" disabled={createEvent.isPending}>
                            {createEvent.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                            Simpan
                        </Button>
                    </div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
