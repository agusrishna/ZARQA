import type { ReactNode } from 'react';
import { Drawer } from 'vaul';

export function BottomSheet({
  open,
  onOpenChange,
  title,
  trigger,
  children,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  trigger?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange}>
      {trigger && <Drawer.Trigger asChild>{trigger}</Drawer.Trigger>}
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Drawer.Content className="fixed bottom-0 left-0 right-0 z-50 mx-auto flex max-h-[85vh] w-full max-w-3xl flex-col rounded-t-2xl bg-white p-4">
          <Drawer.Title className="mb-3 text-sm font-semibold text-neutral-900">{title}</Drawer.Title>
          <div className="flex-1 overflow-y-auto">{children}</div>
          {footer && <div className="mt-4">{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
