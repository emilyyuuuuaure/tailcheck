import { ReportScreen } from "@/components/ReportScreen";

export default function CheckPage({ params }: { params: { mint: string } }) {
  return <ReportScreen mint={decodeURIComponent(params.mint)} />;
}
