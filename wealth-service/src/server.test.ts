describe('server bootstrap', () => {
  afterEach(() => {
    jest.resetModules();
    jest.restoreAllMocks();
  });

  it('should start the app with configured host and port', async () => {
    const listen = jest.fn().mockResolvedValue(undefined);
    const error = jest.fn();

    jest.doMock('./app', () => ({
      app: {
        listen,
        log: { error },
      },
    }));
    jest.doMock('./config/env', () => ({
      env: { PORT: 3005 },
    }));

    jest.isolateModules(() => {
      require('./server');
    });

    expect(listen).toHaveBeenCalledWith({ port: 3005, host: '0.0.0.0' });
  });

  it('should log and exit when app startup fails', async () => {
    const listen = jest.fn().mockRejectedValue(new Error('listen failed'));
    const error = jest.fn();
    const exitSpy = jest.spyOn(process, 'exit').mockImplementation((() => undefined) as any);

    jest.doMock('./app', () => ({
      app: {
        listen,
        log: { error },
      },
    }));
    jest.doMock('./config/env', () => ({
      env: { PORT: 3005 },
    }));

    jest.isolateModules(() => {
      require('./server');
    });
    await new Promise((resolve) => setImmediate(resolve));

    expect(error).toHaveBeenCalled();
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
