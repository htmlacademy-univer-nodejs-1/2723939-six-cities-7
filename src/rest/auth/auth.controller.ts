import {Request, Response} from 'express';
import {inject, injectable} from 'inversify';
import {Component} from '../../shared/types/component.enum.js';
import {Controller} from '../http/controller.js';
import {getUserResponse} from '../http/response-objects.js';
import {RequestAuth} from './request-auth.js';
import {LoginDto, SessionService} from './session.service.js';
import {LoginRequestDto} from '../http/request-dtos.js';
import {ValidateMiddleware} from '../http/validate.middleware.js';
import {AuthMiddleware} from './auth.middleware.js';

@injectable()
export class AuthController extends Controller {
  constructor(
    @inject(Component.SessionService) private readonly sessions: SessionService
  ) {
    super('/auth');
    this.register({method: 'post', path: '/login', handler: this.login,
      middleware: [new ValidateMiddleware(LoginRequestDto)]});
    const authorized = new AuthMiddleware(sessions);
    this.register({method: 'get', path: '/status', handler: AuthController.getStatus, middleware: [authorized]});
    this.register({method: 'delete', path: '/logout', handler: this.logout, middleware: [authorized]});
  }

  private async login(request: Request, response: Response): Promise<void> {
    const data: LoginDto = request.body;
    const {token, user} = await this.sessions.login(data);
    Controller.sendOk(response, {token, tokenType: 'Bearer', user: getUserResponse(response.locals.publicUrl, user)});
  }

  private static async getStatus(_request: Request, response: Response): Promise<void> {
    Controller.sendOk(response, getUserResponse(response.locals.publicUrl, response.locals.user));
  }

  private async logout(request: Request, response: Response): Promise<void> {
    await this.sessions.logout(RequestAuth.getToken(request));
    Controller.sendNoContent(response);
  }
}
