export interface MockSupabaseClient {
  from: jest.Mock<any, any>;
  select: jest.Mock<any, any>;
  eq: jest.Mock<any, any>;
  order: jest.Mock<any, any>;
  range: jest.Mock<any, any>;
  gte: jest.Mock<any, any>;
  lte: jest.Mock<any, any>;
  limit: jest.Mock<any, any>;
  ilike: jest.Mock<any, any>;
  in: jest.Mock<any, any>;
  then: jest.Mock<any, any>;
  catch: jest.Mock<any, any>;
  response: any;
  single: jest.Mock<Promise<any>, any>;
  insert: jest.Mock<any, any>;
  update: jest.Mock<any, any>;
  delete: jest.Mock<any, any>;
  [key: string]: any;
}

export function createMockSupabase(): MockSupabaseClient {
  const mockSupabase = {
    response: { data: null, error: null, count: undefined },
    from: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    range: jest.fn().mockReturnThis(),
    gte: jest.fn().mockReturnThis(),
    lte: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    ilike: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    then: jest.fn(function (resolve: any, reject: any) {
      return Promise.resolve(mockSupabase.response).then(resolve, reject);
    }),
    catch: jest.fn(function (onRejected: any) {
      return Promise.resolve(mockSupabase.response).catch(onRejected);
    }),
    single: jest.fn().mockImplementation(() => Promise.resolve(mockSupabase.response)),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
  } as unknown as MockSupabaseClient;

  return mockSupabase;
}
