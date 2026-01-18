import { useProjects, useProjectProgress } from "@/hooks/use-projects";
import MapComponent from "@/components/MapComponent";
import Navigation from "@/components/Navigation";
import CreateProjectDialog from "@/components/CreateProjectDialog";
import { Loader2, Calendar, DollarSign, MapPin, ArrowUpRight } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Link } from "wouter";
import { format } from "date-fns";

export default function Home() {
  const { data: projects, isLoading, error } = useProjects();
  
  const totalValue = projects?.reduce((sum, p) => sum + p.contractValue, 0) || 0;
  const activeProjects = projects?.filter(p => p.status === "In Progress").length || 0;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center text-red-500">
        Error loading projects: {error.message}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 pb-20">
      <Navigation />
      
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold text-gray-900">Project Dashboard</h1>
            <p className="text-muted-foreground mt-1">Overview of all active construction sites and progress</p>
          </div>
          <CreateProjectDialog />
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Projects</CardTitle>
              <MapPin className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{projects?.length || 0}</div>
              <p className="text-xs text-muted-foreground">
                {activeProjects} active now
              </p>
            </CardContent>
          </Card>
          
          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Contract Value</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumSignificantDigits: 3 }).format(totalValue)}
              </div>
              <p className="text-xs text-muted-foreground">
                Across all sites
              </p>
            </CardContent>
          </Card>

          <Card className="border-border/50 shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Status Overview</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="flex gap-2 mt-1">
                <span className="text-xs px-2 py-1 bg-blue-100 text-blue-700 rounded-full font-medium">
                  {projects?.filter(p => p.status === "In Progress").length} Active
                </span>
                <span className="text-xs px-2 py-1 bg-green-100 text-green-700 rounded-full font-medium">
                  {projects?.filter(p => p.status === "Completed").length} Done
                </span>
                <span className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded-full font-medium">
                  {projects?.filter(p => p.status === "Delayed").length} Delayed
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Main Map Area */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="overflow-hidden border-border/50 shadow-lg">
              <MapComponent projects={projects || []} className="h-[500px] w-full" />
            </Card>
          </div>

          {/* Side List */}
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold font-display">Recent Projects</h2>
            </div>
            
            <div className="space-y-4">
              {projects?.slice(0, 5).map(project => (
                <ProjectListItem key={project.id} project={project} />
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function ProjectListItem({ project }: { project: any }) {
  const { data: progress } = useProjectProgress(project.id);
  const latestProgress = progress && progress.length > 0 
    ? [...progress].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())[0]
    : null;

  return (
    <Link href={`/projects/${project.id}`}>
      <div className="group bg-white p-4 rounded-xl border border-border/60 hover:border-primary/50 hover:shadow-md transition-all cursor-pointer">
        <div className="flex justify-between items-start mb-2">
          <h3 className="font-semibold text-gray-900 group-hover:text-primary transition-colors">
            {project.name}
          </h3>
          <ArrowUpRight className="w-4 h-4 text-muted-foreground group-hover:text-primary" />
        </div>
        
        <div className="flex items-center gap-2 mb-3">
           <span className={`text-[10px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-sm ${
            project.status === 'Completed' ? 'bg-green-100 text-green-700' :
            project.status === 'Delayed' ? 'bg-red-100 text-red-700' :
            'bg-blue-100 text-blue-700'
          }`}>
            {project.status}
          </span>
          <span className="text-xs text-muted-foreground">
            Started {format(new Date(project.startDate), 'MMM yyyy')}
          </span>
        </div>

        <div className="flex justify-between items-end">
          <div className="flex-1 mr-4">
            <div className="flex justify-between text-[10px] text-muted-foreground uppercase font-semibold mb-1">
              <span>Progress</span>
              <span>{latestProgress?.actualProgress.toFixed(1) || 0}%</span>
            </div>
            <div className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
              <div 
                className={`h-full transition-all duration-500 ${
                  !latestProgress ? 'bg-gray-300' :
                  latestProgress.actualProgress >= latestProgress.plannedProgress ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
                style={{ width: `${latestProgress?.actualProgress || 0}%` }}
              />
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-muted-foreground uppercase font-semibold">Value</p>
            <p className="text-sm font-medium font-mono text-gray-700">
              {new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', notation: 'compact' }).format(project.contractValue)}
            </p>
          </div>
        </div>
      </div>
    </Link>
  );
}
