"""HTTP layer of the recommendation service (CONTRACT.md sections 5 and 6). Run it with src-ai/serve.py."""
import threading

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.exceptions import HTTPException

from . import schemas
from .service import RecoService, ServiceError

ERRORS = {code: {"model": schemas.Error} for code in (400, 404, 500, 503)}


def _error(status, code, message):
	return JSONResponse(status_code=status, content={"error": code, "message": message})


def create_app(service_factory=RecoService, background=True):
	"""background=True: models load in a thread; until then every route answers 503 model_not_loaded."""
	app = FastAPI(title="Flowshopper recommendation service", version="0.1", responses=ERRORS)
	app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
	state = {"service": None, "error": None}

	def load():
		try:
			state["service"] = service_factory()
		except Exception as error:
			state["error"] = f"{type(error).__name__}: {error}"

	if background:
		threading.Thread(target=load, daemon=True).start()
	else:
		load()

	def service():
		if state["service"] is None:
			raise ServiceError(503, "model_not_loaded", state["error"] or "the models are loading")
		return state["service"]

	@app.exception_handler(ServiceError)
	async def service_error(request, error):
		return _error(error.status, error.code, error.message)

	@app.exception_handler(RequestValidationError)
	async def validation_error(request, error):
		first = error.errors()[0]
		return _error(400, "invalid_parameter", f"{'.'.join(map(str, first['loc']))}: {first['msg']}")

	@app.exception_handler(HTTPException)
	async def unknown_endpoint(request, error):  # 404 and 405 from the router
		return _error(404, "unknown_endpoint", f"No endpoint {request.method} {request.url.path}")

	@app.exception_handler(Exception)
	async def unexpected_error(request, error):  # never a generic error page (CONTRACT.md section 5)
		return _error(500, "internal_error", type(error).__name__)

	# ----- recommendations -----

	@app.get("/recommendations/popular", response_model=schemas.Recommendations)
	def popular(villager_id: str | None = None, limit: int | None = None):
		return service().popular(villager_id, limit)

	@app.get("/recommendations/usual", response_model=schemas.Recommendations)
	def usual(villager_id: str | None = None, limit: int | None = None):
		return service().usual(villager_id, limit)

	@app.get("/recommendations/buy-it-again", response_model=schemas.Recommendations)
	def buy_it_again(villager_id: str | None = None, limit: int | None = None):
		return service().buy_it_again(villager_id, limit)

	@app.get("/recommendations/for-you", response_model=schemas.Recommendations)
	def for_you(villager_id: str | None = None, limit: int | None = None):
		return service().for_you(villager_id, limit)

	@app.get("/recommendations/similar", response_model=schemas.Recommendations)
	def similar(product_id: str | None = None, villager_id: str | None = None, limit: int | None = None,
			context: str | None = None, reason: str | None = None):
		# `context` asked by the Web team (DECISIONS.md D-002); `reason` kept until CONTRACT.md is updated.
		return service().similar_products(product_id, villager_id, limit, context or reason)

	@app.post("/recommendations/rerank", response_model=schemas.Reranked)
	def rerank(body: schemas.RerankRequest):
		return service().rerank(body.villager_id, body.product_ids)

	# ----- villagers and events -----

	@app.post("/villagers", status_code=201, response_model=schemas.VillagerCreated, responses={200: {"model": schemas.VillagerCreated}})
	def add_villager(body: schemas.VillagerRequest):
		created = service().add_villager(body.villager_id)
		return JSONResponse(status_code=201 if created else 200, content={"villager_id": body.villager_id, "created": created})

	@app.put("/villagers/{villager_id}/preferences", response_model=schemas.Preferences)
	def preferences(villager_id: str, body: schemas.PreferencesRequest):
		return service().set_preferences(villager_id, body.model_dump())

	@app.delete("/villagers/{villager_id}", status_code=204)
	def delete_villager(villager_id: str):
		service().delete_villager(villager_id)
		return Response(status_code=204)

	@app.post("/events", status_code=202, response_model=schemas.EventsResult)
	def events(body: schemas.EventsRequest):
		return service().events({"events": body.events})

	@app.get("/health", response_model=schemas.Health)
	def health():
		s = state["service"]
		return {"status": "ready" if s else "error" if state["error"] else "loading", "load_seconds": s and round(s.load_seconds, 1), "error": state["error"]}

	default_openapi = app.openapi

	def openapi():  # invalid bodies answer 400 invalid_parameter, never FastAPI's 422
		if app.openapi_schema is None:
			for path in default_openapi()["paths"].values():
				for operation in path.values():
					operation["responses"].pop("422", None)
			for name in ("HTTPValidationError", "ValidationError"):
				app.openapi_schema["components"]["schemas"].pop(name, None)
		return app.openapi_schema

	app.openapi = openapi
	return app

