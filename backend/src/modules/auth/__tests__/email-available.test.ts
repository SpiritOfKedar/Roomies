import { isEmailAvailable } from '../auth.service';
import { emailAvailableSchema } from '../auth.schema';
import * as usersRepo from '../../users/users.repository';

jest.mock('../../../shared/db/prisma', () => ({ prisma: {} }));
jest.mock('../../users/users.repository');
jest.mock('../../../shared/utils/google-oauth', () => ({}));

const mockedUsersRepo = usersRepo as jest.Mocked<typeof usersRepo>;

describe('email availability (live sign-up check)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('is available when no account holds the email', async () => {
    mockedUsersRepo.emailExists.mockResolvedValue(false);

    await expect(isEmailAvailable('new@example.com')).resolves.toBe(true);
    expect(mockedUsersRepo.emailExists).toHaveBeenCalledWith('new@example.com');
  });

  it('is taken when an account already holds the email', async () => {
    mockedUsersRepo.emailExists.mockResolvedValue(true);

    await expect(isEmailAvailable('jane@example.com')).resolves.toBe(false);
  });

  it('lower-cases the email exactly as register does, so Jane@ and jane@ are one account', async () => {
    const parsed = await emailAvailableSchema.parseAsync({ email: 'Jane@Example.COM' });

    expect(parsed.email).toBe('jane@example.com');
  });

  it('rejects input that is not an email', async () => {
    await expect(emailAvailableSchema.parseAsync({ email: 'jane@' })).rejects.toThrow();
    await expect(emailAvailableSchema.parseAsync({})).rejects.toThrow();
  });
});
