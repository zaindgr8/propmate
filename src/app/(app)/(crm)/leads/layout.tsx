/** The leads list, plus the side panel a lead opens in when you click it there (@panel). */
export default function LeadsLayout({ children, panel }: { children: React.ReactNode; panel: React.ReactNode }) {
  return (
    <>
      {children}
      {panel}
    </>
  );
}
