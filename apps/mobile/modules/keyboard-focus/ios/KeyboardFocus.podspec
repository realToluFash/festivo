Pod::Spec.new do |s|
  s.name           = 'KeyboardFocus'
  s.version        = '0.0.0'
  s.summary        = 'A view that takes focus from a hardware keyboard tells JS onFocus and onBlur on iOS, as it does on Android (sc-41330).'
  s.author         = 'Soirely'
  s.homepage       = 'https://soirely.com'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.source_files = '**/*.{h,mm}'
  s.pod_target_xcconfig = {
    'CLANG_CXX_LANGUAGE_STANDARD' => 'c++20',
  }

  install_modules_dependencies(s)
end
