import type { Metadata } from 'next';
import { DashboardClient } from '@/components/dashboard/DashboardClient';

export const metadata: Metadata = {
  title: 'Municipal Command Dashboard',
  description:
    'NagarPulse UP operator dashboard for GIS hotspot clustering, AI triage verification, live fleet simulation, and CVRP route optimization.',
};

export default function HomePage() {
  return <DashboardClient />;
}
