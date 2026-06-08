export function ModulePlaceholder({ title }: { title: string }) {
  return (
    <div>
      <h1 className="text-heading font-semibold text-primary">{title}</h1>
      <p className="mt-2 text-body text-muted">This module will be expanded in a later sprint.</p>
    </div>
  );
}
