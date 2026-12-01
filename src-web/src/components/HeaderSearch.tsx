import { useEffect, useId, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { CATEGORIES } from "~/types";

export function HeaderSearch() {
	const navigate = useNavigate();
	const location = useLocation();
	const params = new URLSearchParams(location.pathname === "/search" ? location.search : "");
	const [q, setQ] = useState(params.get("q") ?? "");
	const [aisle, setAisle] = useState(params.get("aisle") ?? "");
	const id = useId();

	useEffect(() => {
		if (location.pathname === "/search") {
			const next = new URLSearchParams(location.search);
			setQ(next.get("q") ?? "");
			setAisle(next.get("aisle") ?? "");
		}
	}, [location.pathname, location.search]);

	const submit = (event: FormEvent) => {
		event.preventDefault();
		const next = new URLSearchParams();
		if (q.trim()) {
			next.set("q", q.trim());
		}
		if (aisle) {
			next.set("aisle", aisle);
		}
		navigate(`/search${next.size ? `?${next}` : ""}`);
	};

	return (
		<form role="search" className="header-search" onSubmit={submit}>
			<label htmlFor={`${id}-aisle`} className="visually-hidden">Aisle to search in</label>
			<select id={`${id}-aisle`} className="header-search-aisle" value={aisle} onChange={(e) => setAisle(e.target.value)}>
				<option value="">All aisles</option>
				{CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
			</select>
			<label htmlFor={`${id}-q`} className="visually-hidden">Search the store</label>
			<input id={`${id}-q`} type="search" className="header-search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Flowshopper" />
			<button type="submit" className="header-search-button">
				<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
				<span className="visually-hidden">Search</span>
			</button>
		</form>
	);
}
