export function Header({ repo }: { repo: { name: string; branch: string } | null }) {
  return (
    <header className="header">
      <strong>AI Workbench</strong>
      {repo && <span className="repo">{repo.name}</span>}
    </header>
  );
}
