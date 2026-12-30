import type { Metadata } from 'next';
import { CitizenReportClient } from '@/components/citizen/CitizenReportClient';

export const metadata: Metadata = {
  title: 'शिकायत दर्ज करें / Report Civic Issue',
  description:
    'Everyday Hindi & English citizen problem reporting PWA for Lucknow, Varanasi, Kanpur, and rural UP.',
};

export default function CitizenReportPage() {
  return <CitizenReportClient />;
}
