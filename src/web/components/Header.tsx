export function Header({ repo }: { repo: { name: string; branch: string } | null }) {
  return (
    <header className="header">
      <strong>AI Workbench</strong>
      {repo && (
        <span className="repo">
          {repo.name} <span className="branch">⎇ {repo.branch}</span>
        </span>
      )}
    </header>
  );
}
