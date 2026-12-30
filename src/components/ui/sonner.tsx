import { Toaster as Sonner, type ToasterProps } from 'sonner';

export function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="dark"
      position="bottom-right"
      toastOptions={{
        style: {
          background: '#18181b',
          color: '#f4f4f5',
          border: '1px solid #27272a',
          borderRadius: '0px',
          fontSize: '12px',
          fontFamily: 'var(--font-sans)',
          boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.5)',
        },
        classNames: {
          success: '!border-lime-400/35',
          error: '!border-red-500/45',
        },
      }}
      {...props}
    />
  );
}
