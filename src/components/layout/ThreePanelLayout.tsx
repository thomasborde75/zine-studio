import type { ReactNode } from 'react';

interface Props {
  topBar: ReactNode;
  toolbar: ReactNode;
  left: ReactNode;
  center: ReactNode;
  right: ReactNode;
  bottom: ReactNode;
}

export default function ThreePanelLayout({ topBar, toolbar, left, center, right, bottom }: Props) {
  return (
    <div className="h-screen w-screen flex flex-col bg-ink text-paper">
      {topBar}
      {toolbar}
      <div className="flex-1 flex min-h-0">
        <div className="w-[260px] shrink-0 min-h-0">{left}</div>
        <div className="flex-1 min-w-0 min-h-0">{center}</div>
        <div className="w-[300px] shrink-0 min-h-0">{right}</div>
      </div>
      <div className="h-[84px] shrink-0">{bottom}</div>
    </div>
  );
}
