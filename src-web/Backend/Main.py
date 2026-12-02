from Common import *;


import asyncio;
import uvicorn;








async def ignition():
	TSNA.init();
	Log.stateless("Launching FastAPI Server...");


	UVICORN: uvicorn.Server = uvicorn.Server(
		uvicorn.Config(API, host="0.0.0.0", port=0, log_level=40)
	);

	TASK: asyncio.Task[Any] = asyncio.create_task(UVICORN.serve());
	while (not UVICORN.started):
		await asyncio.sleep(0.01);


	# Get the dynamically chosen port and edit the NGINX Configuration of the Frontend so that it can point to the Backend correctly.
	# This does assume that this program runs as root, and since we're under docker, this should be the case.
	PORT = UVICORN.servers[0].sockets[0].getsockname()[1];
	#File.write("/etc/nginx/sites-available/backend.conf", "upstream flowshopper-backend {\n\tserver backend:" + str(PORT) + ";\n}");
	Log.ok(f"Port {PORT}");
	await TASK;
	# FLOWSHOPPER NOTICE: Irrelevant, code artifact from old projects, still not a bad idea to leave it though.










if (__name__ != "__main__"): TSNA.denyImport();
else: asyncio.run(ignition());