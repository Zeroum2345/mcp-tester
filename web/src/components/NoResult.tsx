export function NoResult() {
  return (
    <>
      <h1>No result to show</h1>
      <p>
        This page reads <code>result.json</code>, and it is missing or damaged. Create it with{" "}
        <code>toolverdict export</code> and reload.
      </p>
    </>
  );
}
