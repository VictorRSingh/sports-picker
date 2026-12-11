// Real adapter candidate; never invoked by mock tests or existing services.
import * as oauth from 'oauth4webapi';
const as={issuer:'https://discord.com',authorization_endpoint:'https://discord.com/oauth2/authorize',token_endpoint:'https://discord.com/api/oauth2/token',code_challenge_methods_supported:['S256'],authorization_response_iss_parameter_supported:true};
export function discordProvider({clientId,clientSecret,origin}){
 if(!/^[1-9][0-9]{16,19}$/.test(clientId)||typeof clientSecret!=='string'||clientSecret.length<20)throw Error('Invalid Discord configuration');
 const u=new URL(origin);if(u.protocol!=='https:'||u.origin!==origin)throw Error('HTTPS origin required');
 const redirect=origin+'/api/auth/discord/callback',client={client_id:clientId};
 return {
  async authorizationURL(state,verifier){const url=new URL(as.authorization_endpoint);url.search=new URLSearchParams({client_id:clientId,response_type:'code',redirect_uri:redirect,scope:'identify',state,code_challenge:await oauth.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});return url.href},
  async subject(params,state,verifier){
   const validated=oauth.validateAuthResponse(as,client,params,state);
   const response=await oauth.authorizationCodeGrantRequest(as,client,oauth.ClientSecretPost(clientSecret),validated,redirect,verifier,{signal:AbortSignal.timeout(10000)});
   const tokens=await oauth.processAuthorizationCodeResponse(as,client,response);
   if(tokens.token_type.toLowerCase()!=='bearer')throw Error('Unexpected token type');
   const r=await fetch('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+tokens.access_token},redirect:'error',signal:AbortSignal.timeout(10000)});
   if(!r.ok)throw Error('Identity unavailable');const user=await r.json();
   if(typeof user.id!=='string'||!/^[1-9][0-9]{16,19}$/.test(user.id))throw Error('Invalid identity');
   return user.id
  }
 }
}
