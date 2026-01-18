import { useParams } from "wouter";
import { useProject, useProjectProgress, useDeleteProject } from "@/hooks/use-projects";
import Navigation from "@/components/Navigation";
import SCurveChart from "@/components/SCurveChart";
import AddProgressLogDialog from "@/components/AddProgressLogDialog";
import { Loader2, ArrowLeft, Calendar, DollarSign, MapPin, Trash2 } from "lucide-react";
import { Link, useLocation } from "wouter";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import MapComponent from "@/components/MapComponent";

export default function ProjectDetail() {
  const params = useParams();
  const id = Number(params.id);
  const [, setLocation] = useLocation();
  
  const { data: project, isLoading: pLoading } = useProject(id);
  const { data: progress, isLoading: lLoading } = useProjectProgress(id);
  const deleteProject = useDeleteProject();

  if (pLoading || lLoading) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="min-h-screen flex items-center justify-center flex-col gap-4">
        <h1 className="text-2xl font-bold">Project Not Found</h1>
        <Link href="/"><Button>Go Home</Button></Link>
      </div>
    );
  }

  const handleDelete = () => {
    deleteProject.mutate(id, {
      onSuccess: () => setLocation("/")
    });
  };

  const latestProgress = progress && progress.length > 0 
    ? [...progress].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0] 
    : null;

  const totalDays = project ? Math.ceil((new Date(project.endDate).getTime() - new Date(project.startDate).getTime()) / (1000 * 60 * 60 * 24)) : 0;
  const daysElapsed = project ? Math.max(0, Math.ceil((new Date().getTime() - new Date(project.startDate).getTime()) / (1000 * 60 * 60 * 24))) : 0;
  const remainingDays = Math.max(0, totalDays - daysElapsed);
  const timeProgress = totalDays > 0 ? Math.min(100, (daysElapsed / totalDays) * 100) : 0;

  return (
    <div className="min-h-screen bg-muted/30 pb-20">
      <Navigation />
      
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="mb-8">
          <Link href="/" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-4 transition-colors">
            <ArrowLeft className="w-4 h-4 mr-1" /> Back to Dashboard
          </Link>
          
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <h1 className="text-3xl font-display font-bold text-gray-900">{project.name}</h1>
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${
                    project.status === 'Completed' ? 'bg-green-100 text-green-700' :
                    project.status === 'Delayed' ? 'bg-red-100 text-red-700' :
                    'bg-blue-100 text-blue-700'
                }`}>
                  {project.status}
                </span>
              </div>
              <p className="text-muted-foreground max-w-2xl">{project.description}</p>
            </div>

            <div className="flex items-center gap-3">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="icon" className="shadow-sm">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This action cannot be undone. This will permanently delete the project and all its progress data.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">Delete</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              
              <AddProgressLogDialog projectId={project.id} />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
          <Card className="lg:col-span-2 overflow-hidden border-primary/10">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2 bg-primary/5">
              <CardTitle className="text-base font-bold">Overall Physical Progress</CardTitle>
              <div className="text-right">
                <span className="text-2xl font-bold text-primary">{latestProgress?.actualProgress.toFixed(1) || 0}%</span>
                <span className="text-xs text-muted-foreground ml-2">vs {latestProgress?.plannedProgress.toFixed(1) || 0}% Planned</span>
              </div>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="space-y-4">
                <div className="h-4 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div 
                    className={`h-full transition-all duration-1000 ${
                      !latestProgress ? 'bg-gray-300' :
                      latestProgress.actualProgress >= latestProgress.plannedProgress ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${latestProgress?.actualProgress || 0}%` }}
                  />
                </div>
                <div className="flex justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-sm bg-emerald-500" />
                    <span className="text-muted-foreground">Actual Progress</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="w-3 h-3 rounded-sm bg-blue-400 opacity-30" />
                    <span className="text-muted-foreground">Planned Schedule</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-accent/10">
            <CardHeader className="pb-2 bg-accent/5">
              <CardTitle className="text-base font-bold">Time Progress</CardTitle>
            </CardHeader>
            <CardContent className="pt-6">
              <div className="text-center mb-4">
                <div className="text-3xl font-bold text-accent">{remainingDays}</div>
                <div className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">Days Remaining</div>
              </div>
              <div className="space-y-2">
                <div className="h-2 w-full bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-accent transition-all duration-1000" style={{ width: `${timeProgress}%` }} />
                </div>
                <div className="flex justify-between text-[10px] font-bold text-muted-foreground uppercase">
                  <span>Day {daysElapsed}</span>
                  <span>Total {totalDays} Days</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column: Stats & Map */}
          <div className="space-y-8">
            <div className="grid grid-cols-2 gap-4">
              <Card className="col-span-2">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Contract Value</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold font-mono text-primary">
                    {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR' }).format(project.contractValue)}
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">Start Date</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold">{format(new Date(project.startDate), 'MMM d, yyyy')}</span>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">End Date</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                    <span className="font-semibold">{format(new Date(project.endDate), 'MMM d, yyyy')}</span>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card className="overflow-hidden border-border/50 shadow-md">
              <CardHeader className="pb-0 border-b border-border/10 bg-muted/20">
                <CardTitle className="text-sm font-medium flex items-center gap-2 py-2">
                  <MapPin className="w-4 h-4" /> Location
                </CardTitle>
              </CardHeader>
              <div className="h-[250px]">
                <MapComponent 
                  projects={[project]} 
                  center={[project.latitude, project.longitude]} 
                  zoom={13} 
                  className="h-full w-full"
                />
              </div>
            </Card>

            {latestProgress && (
              <Card className="bg-gradient-to-br from-primary/5 to-transparent border-primary/20">
                <CardHeader>
                  <CardTitle className="text-lg">Latest Update</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex justify-between items-center mb-4">
                    <span className="text-sm text-muted-foreground">{format(new Date(latestProgress.date), 'MMMM d, yyyy')}</span>
                    <span className={`text-sm font-bold ${latestProgress.actualProgress >= latestProgress.plannedProgress ? 'text-emerald-600' : 'text-red-600'}`}>
                      {latestProgress.actualProgress >= latestProgress.plannedProgress ? 'On Track' : 'Behind Schedule'}
                    </span>
                  </div>
                  <p className="text-sm italic text-gray-700 bg-white/50 p-3 rounded-lg border border-primary/10">
                    "{latestProgress.comments || "No comments"}"
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right Column: Chart & Table */}
          <div className="lg:col-span-2 space-y-8">
            <SCurveChart data={progress || []} height={400} />

            <Card>
              <CardHeader>
                <CardTitle>Progress History</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left">
                        <th className="py-3 px-2 font-medium text-muted-foreground">Date</th>
                        <th className="py-3 px-2 font-medium text-muted-foreground">Planned %</th>
                        <th className="py-3 px-2 font-medium text-muted-foreground">Actual %</th>
                        <th className="py-3 px-2 font-medium text-muted-foreground">Variance</th>
                        <th className="py-3 px-2 font-medium text-muted-foreground">Comments</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {progress?.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).map((log) => {
                        const variance = log.actualProgress - log.plannedProgress;
                        return (
                          <tr key={log.id} className="hover:bg-muted/30 transition-colors">
                            <td className="py-3 px-2">{format(new Date(log.date), 'MMM d, yyyy')}</td>
                            <td className="py-3 px-2 font-medium">{log.plannedProgress.toFixed(1)}%</td>
                            <td className="py-3 px-2 font-bold">{log.actualProgress.toFixed(1)}%</td>
                            <td className={`py-3 px-2 font-bold ${variance >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                              {variance > 0 ? '+' : ''}{variance.toFixed(1)}%
                            </td>
                            <td className="py-3 px-2 text-muted-foreground truncate max-w-[200px]">{log.comments}</td>
                          </tr>
                        );
                      })}
                      {(!progress || progress.length === 0) && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted-foreground">
                            No progress logs yet. Click "Update Progress" to add one.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
