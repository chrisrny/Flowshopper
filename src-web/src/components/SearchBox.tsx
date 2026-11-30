import { useId, useState, type FormEvent } from "react";
import { useNavigate } from "react-router";

export function SearchBox({ initial = "", label = "Search the store" }: { initial?: string; label?: string }) {
	const [value, setValue] = useState(initial);
	const navigate = useNavigate();
	const id = useId();

	const submit = (event: FormEvent) => {
		event.preventDefault();
		const params = new URLSearchParams();
		if (value.trim()) {
			params.set("q", value.trim());
		}
		navigate(`/search${params.size ? `?${params}` : ""}`);
	};

	return (
		<form role="search" className="search-box" onSubmit={submit}>
			<label htmlFor={id}>{label}</label>
			<div className="search-row">
				<input id={id} type="search" className="input input-large" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Milk, bread, apples…" />
				<button type="submit" className="button button-primary button-large">Search</button>
			</div>
		</form>
	);
}
