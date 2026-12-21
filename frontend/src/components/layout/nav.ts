import {
  Bell,
  Briefcase,
  FileText,
  LayoutDashboard,
  type LucideIcon,
  Settings,
  Sparkles,
} from 'lucide-react'

/** The sidebar's pages, in order (spec §10). Both the sidebar and the phone menu render this. */
export const NAV_ITEMS: readonly { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'Applications', to: '/applications', icon: Briefcase },
  { label: 'Resumes', to: '/resumes', icon: FileText },
  { label: 'Job Matcher', to: '/matcher', icon: Sparkles },
  { label: 'Reminders', to: '/reminders', icon: Bell },
  { label: 'Settings', to: '/settings', icon: Settings },
]
