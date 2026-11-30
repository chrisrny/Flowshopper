import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { ApiError } from "~/api/store";
import { PageTitle } from "~/components/Layout";
import { useSession } from "~/state/session";
import { useStore } from "~/state/store";

const EXAMPLES = [
	{ id: "V-0042", note: "a regular with 42 orders" },
	{ id: "V-0026", note: "avoids gluten and nuts" },
	{ id: "V-0014", note: "vegan" },
	{ id: "V-0035", note: "only 1 order so far" }
];

export function SignInPage({ notice }: { notice?: string }) {
	const { signIn, createVillager } = useSession();
	const { store } = useStore();
	const navigate = useNavigate();
	const [value, setValue] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const id = useId();

	const submit = async (event: FormEvent) => {
		event.preventDefault();
		if (!value.trim()) {
			setError("Type your villager number, for example V-0042.");
			return;
		}
		setBusy(true);
		setError(null);
		try {
			const villager = await signIn(value);
			navigate(villager.onboarded ? "/" : "/welcome", { replace: true });
		} catch (cause) {
			setError(cause instanceof ApiError && cause.code === "unknown_villager"
				? `We could not find the villager number ${value.trim().toUpperCase()}. Check it, or create a new account below.`
				: "Signing in did not work. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	const create = async () => {
		setBusy(true);
		try {
			await createVillager();
			navigate("/welcome", { replace: true });
		} catch {
			setError("The new account could not be created. Please try again.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="narrow stack">
			<PageTitle title="Sign in">Welcome to Flowshopper</PageTitle>
			<p className="lead">The island's grocery store. Sign in to find your usual products.</p>
			{notice && <p className="notice" role="status">{notice}</p>}
			<form className="card stack" onSubmit={submit} noValidate>
				<div className="field">
					<label htmlFor={`${id}-villager`}>Your villager number</label>
					<p id={`${id}-hint`} className="help">It looks like V-0042.</p>
					<input
						id={`${id}-villager`}
						className="input input-large"
						value={value}
						onChange={(e) => setValue(e.target.value)}
						autoComplete="username"
						autoCapitalize="characters"
						spellCheck={false}
						aria-describedby={error ? `${id}-hint ${id}-error` : `${id}-hint`}
						aria-invalid={!!error}
					/>
					{error && <p id={`${id}-error`} className="error" role="alert">{error}</p>}
				</div>
				<div>
					<button type="submit" className="button button-primary button-large" disabled={busy}>Sign in</button>
				</div>
			</form>
			<section className="card stack" aria-labelledby={`${id}-new`}>
				<h2 id={`${id}-new`}>New on the island?</h2>
				<p>Create an account in one step. We will ask what you want to avoid, then you can start shopping.</p>
				<div>
					<button type="button" className="button button-large" onClick={create} disabled={busy}>Create a new account</button>
				</div>
			</section>
			{store?.mode === "mock" && (
				<details className="tester-help">
					<summary>Testing the store? Example villagers</summary>
					<ul>
						{EXAMPLES.map((example) => (
							<li key={example.id}>
								<button type="button" className="link-button" onClick={() => setValue(example.id)}>{example.id}</button>: {example.note}
							</li>
						))}
					</ul>
				</details>
			)}
		</div>
	);
}
