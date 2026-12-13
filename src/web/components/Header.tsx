export function Header({ repo }: { repo: { name: string; branch: string } | null }) {
  return (
    <header className="header">
      <strong>Lineup</strong>
      {repo && <span className="repo">{repo.name}</span>}
    </header>
  );
}
