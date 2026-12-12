import PasskeySignin from './PasskeySignin'
import SigninForm from './SigninForm'

export default function SignInPage() {
  return (
    <>
      <SigninForm />

      <div className="relative my-6">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t border-gray-200 dark:border-dark-border-subtle" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-white dark:bg-[#1A1A1A] px-2 text-gray-500">
            or
          </span>
        </div>
      </div>

      <PasskeySignin />
    </>
  )
}
