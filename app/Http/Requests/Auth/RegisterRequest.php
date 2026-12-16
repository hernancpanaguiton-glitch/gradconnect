<?php

namespace App\Http\Requests\Auth;

use App\Models\User;
use App\Support\Roles;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules;

class RegisterRequest extends FormRequest
{
    /** @var array<int, string> Shared with the page for trying again. */
    public const ID_NUMBER_RULES = ['required', 'string', 'min:4', 'max:50'];

    /** @var array<int, string> `mimes` reads the bytes, not just the name. */
    public const PHOTO_RULES = ['required', 'file', 'mimes:jpg,jpeg,png', 'max:5120'];

    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        $graduates = implode(',', Roles::SELF_SERVICE);

        return [
            'first_name' => ['required', 'string', 'max:255'],
            'last_name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'string', 'lowercase', 'email', 'max:255', 'unique:'.User::class],
            'password' => ['required', 'confirmed', Rules\Password::defaults()],
            'role' => ['required', Rule::in(Roles::REGISTRABLE)],
            // The school ID number, or an employer's business permit number.
            'id_number' => self::ID_NUMBER_RULES,
            'photo' => self::PHOTO_RULES,
            'company_name' => ['exclude_unless:role,'.Roles::INDUSTRY_PARTNER, 'required', 'string', 'max:255'],
            'program_id' => ["exclude_unless:role,{$graduates}", 'required', Rule::exists('departments', 'id')->where('type', 'program')],
            // The year an alumnus graduated, or a student expects to.
            'graduation_year' => ["exclude_unless:role,{$graduates}", 'required', 'integer', 'between:1950,'.(now()->year + 6)],
            // Data Privacy Act of 2012 (RA 10173) — registrants must
            // affirmatively agree before an account is created.
            'consent' => ['accepted'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return [
            'id_number' => $this->input('role') === Roles::INDUSTRY_PARTNER ? 'permit number' : 'ID number',
            'program_id' => 'program',
        ];
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            // A tab opened before the role vocabularies merged still posts
            // "dean" / "alumni_officer"; fold those into the current names.
            'role' => Roles::canonical($this->input('role')),
        ]);
    }
}
