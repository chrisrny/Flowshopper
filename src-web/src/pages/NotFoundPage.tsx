import { Link } from "react-router";
import { PageTitle } from "~/components/Layout";

export function NotFoundPage({ what = "This page does not exist." }: { what?: string }) {
	return (
		<div className="narrow stack">
			<PageTitle title="Not found">Nothing here</PageTitle>
			<p>{what}</p>
			<p><Link to="/">Back to the home page</Link></p>
		</div>
	);
}
