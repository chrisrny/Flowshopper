# Recommendation Routes
from ...Globals import *;
from ... import Auth;
from ... import Type;
from ...Reco import Reco;








@API.get("/v1/recommendations")
def restRecommendations(TOKEN: str = fastapi.Header(alias="Authorization")) -> Type.Response.Recommendations:
	""" All the recommendation lists of the home page, from the recommendation service. """
	UJSON: Type.Data.User = Auth.JWT.verify(TOKEN);
	return Reco.recommendations(UJSON);
